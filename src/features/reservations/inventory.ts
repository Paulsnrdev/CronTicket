import type { Redis } from "@upstash/redis";

// Ticket holds in Redis (docs/architecture.md §7). Every key of an event shares one hash tag, so
// a script can touch all of them atomically. Postgres stays the source of truth: these counters
// can be rebuilt from tier quantities, sold counts and active reservations.
//
//   ct:{evt:<eventId>}:avail:<tierId>   units still available to hold
//   ct:{evt:<eventId>}:holds            sorted set: reservation id → expiry (ms)
//   ct:{evt:<eventId>}:hold:<id>        hash: tier id → units held

const prefix = (eventId: string) => `ct:{evt:${eventId}}:`;

// Gives a hold's units back to its tiers. ZREM decides who does it, so a hold is only ever
// returned once, whether by release, by expiry or by both racing.
const RESTORE = `
local function restore(prefix, id)
  if redis.call('ZREM', prefix .. 'holds', id) == 0 then return 0 end
  local hold = prefix .. 'hold:' .. id
  local items = redis.call('HGETALL', hold)
  for i = 1, #items, 2 do
    redis.call('INCRBY', prefix .. 'avail:' .. items[i], items[i + 1])
  end
  redis.call('DEL', hold)
  return 1
end
local function sweep(prefix, now)
  for _, id in ipairs(redis.call('ZRANGEBYSCORE', prefix .. 'holds', '-inf', now)) do
    restore(prefix, id)
  end
end
`;

// ARGV: prefix, now, expiresAt, holdId, then (tierId, units, initial) per tier. `initial` is ''
// unless the caller was told a counter is missing; it's only ever written if the key is absent.
// Checks every tier before changing any, so a hold is all or nothing. Running it twice with the
// same hold id changes nothing the second time: the Redis client retries after network errors,
// and a retry of a script that already ran must not take the stock twice.
const RESERVE = `${RESTORE}
local prefix, now, expiresAt, id = ARGV[1], ARGV[2], ARGV[3], ARGV[4]
if redis.call('ZSCORE', prefix .. 'holds', id) then return {'ok', ''} end
sweep(prefix, now)
for i = 5, #ARGV, 3 do
  local avail = prefix .. 'avail:' .. ARGV[i]
  if ARGV[i + 2] ~= '' then redis.call('SET', avail, ARGV[i + 2], 'NX') end
  local left = redis.call('GET', avail)
  if not left then return {'uninitialized', ARGV[i]} end
  if tonumber(left) < tonumber(ARGV[i + 1]) then return {'sold_out', ARGV[i]} end
end
for i = 5, #ARGV, 3 do
  redis.call('DECRBY', prefix .. 'avail:' .. ARGV[i], ARGV[i + 1])
  redis.call('HSET', prefix .. 'hold:' .. id, ARGV[i], ARGV[i + 1])
end
redis.call('ZADD', prefix .. 'holds', expiresAt, id)
return {'ok', ''}
`;

const RELEASE = `${RESTORE}
return restore(ARGV[1], ARGV[2])
`;

// A paid hold becomes sold stock: the hold is dropped without giving its units back. If it had
// already expired (a payment completing after the timer), its units went back on sale, so they
// are taken off again. A marker makes a second run a no-op. ARGV: prefix, holdId, then
// (tierId, units) pairs.
const CONVERT = `
local prefix, id = ARGV[1], ARGV[2]
local done = prefix .. 'converted:' .. id
if redis.call('SET', done, '1', 'NX', 'EX', 86400) == false then return 0 end
if redis.call('ZREM', prefix .. 'holds', id) == 1 then
  redis.call('DEL', prefix .. 'hold:' .. id)
  return 1
end
for i = 3, #ARGV, 2 do
  local avail = prefix .. 'avail:' .. ARGV[i]
  if redis.call('EXISTS', avail) == 1 then redis.call('DECRBY', avail, ARGV[i + 1]) end
end
return 2
`;

// ARGV: prefix, now, then tier ids. Sweeps first so expired holds don't hide stock.
const AVAILABLE = `${RESTORE}
sweep(ARGV[1], ARGV[2])
local result = {}
for i = 3, #ARGV do
  result[#result + 1] = redis.call('GET', ARGV[1] .. 'avail:' .. ARGV[i]) or ''
end
return result
`;

export type HoldItem = { tierId: string; quantity: number };

export type ReserveResult =
  | { status: "ok" }
  | { status: "sold_out"; tierId: string }
  | { status: "uninitialized"; tierId: string };

export async function reserveHold(
  redis: Redis,
  hold: { eventId: string; id: string; items: HoldItem[]; expiresAt: Date; initial?: Map<string, number> },
  now: Date,
): Promise<ReserveResult> {
  const args = [prefix(hold.eventId), String(now.getTime()), String(hold.expiresAt.getTime()), hold.id];
  for (const item of hold.items) {
    const initial = hold.initial?.get(item.tierId);
    args.push(item.tierId, String(item.quantity), initial === undefined ? "" : String(Math.max(0, initial)));
  }
  const [status, tierId] = await redis.eval<string[], [string, string]>(RESERVE, [], args);
  return status === "ok" ? { status } : { status: status as "sold_out" | "uninitialized", tierId };
}

// True if this call returned the units; false if the hold was already released or expired.
export async function releaseHold(redis: Redis, eventId: string, holdId: string): Promise<boolean> {
  return (await redis.eval<string[], number>(RELEASE, [], [prefix(eventId), holdId])) === 1;
}

export async function convertHold(redis: Redis, eventId: string, holdId: string, items: HoldItem[]): Promise<void> {
  const args = [prefix(eventId), holdId, ...items.flatMap((item) => [item.tierId, String(item.quantity)])];
  await redis.eval(CONVERT, [], args);
}

// Units left to hold per tier; a tier missing from the map has no counter yet (nobody has
// reserved it since Redis last started), so the caller falls back to Postgres numbers.
export async function availableUnits(
  redis: Redis,
  eventId: string,
  tierIds: string[],
  now: Date,
): Promise<Map<string, number>> {
  if (tierIds.length === 0) return new Map();
  const values = await redis.eval<string[], (string | number)[]>(AVAILABLE, [], [
    prefix(eventId),
    String(now.getTime()),
    ...tierIds,
  ]);
  const available = new Map<string, number>();
  tierIds.forEach((tierId, i) => {
    if (values[i] !== "") available.set(tierId, Math.max(0, Number(values[i])));
  });
  return available;
}


// An organizer changing a live tier's quantity: moves the counter by the difference, refusing
// to take it below zero (that stock is already in someone's cart). ARGV: prefix, tierId, delta.
const ADJUST = `
local avail = ARGV[1] .. 'avail:' .. ARGV[2]
local left = redis.call('GET', avail)
if not left then return 'absent' end
if tonumber(left) + tonumber(ARGV[3]) < 0 then return 'short' end
redis.call('INCRBY', avail, ARGV[3])
return 'ok'
`;

// "absent": no counter yet, so the next reservation builds it from Postgres and nothing needs
// moving; "short": the change would take away stock that's currently held.
export type AdjustResult = "ok" | "short" | "absent";

export async function adjustAvailable(redis: Redis, eventId: string, tierId: string, delta: number): Promise<AdjustResult> {
  return redis.eval<string[], AdjustResult>(ADJUST, [], [prefix(eventId), tierId, String(delta)]);
}

// The nightly correction. Sweeps expired holds, then sets each existing counter to what Postgres
// says is unsold minus what live holds in Redis still have. Counters that don't exist are left
// alone: the next reservation builds them from Postgres anyway. ARGV: prefix, now, then
// (tierId, unsold units) pairs. Returns (tierId, was, now) for each counter it changed.
const RECONCILE = `${RESTORE}
local prefix = ARGV[1]
sweep(prefix, ARGV[2])
local held = {}
for _, id in ipairs(redis.call('ZRANGE', prefix .. 'holds', 0, -1)) do
  local items = redis.call('HGETALL', prefix .. 'hold:' .. id)
  for i = 1, #items, 2 do held[items[i]] = (held[items[i]] or 0) + tonumber(items[i + 1]) end
end
local changed = {}
for i = 3, #ARGV, 2 do
  local avail = prefix .. 'avail:' .. ARGV[i]
  local current = redis.call('GET', avail)
  if current then
    local target = math.max(0, tonumber(ARGV[i + 1]) - (held[ARGV[i]] or 0))
    if tonumber(current) ~= target then
      redis.call('SET', avail, target)
      table.insert(changed, ARGV[i])
      table.insert(changed, current)
      table.insert(changed, tostring(target))
    end
  end
end
return changed
`;

export type CounterFix = { tierId: string; was: number; now: number };

export async function reconcileCounters(
  redis: Redis,
  eventId: string,
  unsold: { tierId: string; units: number }[],
  now: Date,
): Promise<CounterFix[]> {
  if (unsold.length === 0) return [];
  const args = [prefix(eventId), String(now.getTime()), ...unsold.flatMap((tier) => [tier.tierId, String(tier.units)])];
  const changed = await redis.eval<string[], (string | number)[]>(RECONCILE, [], args);
  const fixes: CounterFix[] = [];
  for (let i = 0; i < changed.length; i += 3) {
    fixes.push({ tierId: String(changed[i]), was: Number(changed[i + 1]), now: Number(changed[i + 2]) });
  }
  return fixes;
}
