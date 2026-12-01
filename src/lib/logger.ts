type Level = "info" | "warn" | "error";
type Context = Record<string, unknown>;

// Matches keys whose values must never reach logs: credentials, tokens, payment signatures.
const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|signature|api[-_]?key/i;
const MAX_DEPTH = 5;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        SENSITIVE_KEY.test(key) ? "[redacted]" : redact(v, depth + 1),
      ]),
    );
  }
  return value;
}

// One JSON object per line, which Vercel's log drain indexes by field.
function write(level: Level, message: string, context?: Context) {
  const line = JSON.stringify({
    level,
    message,
    time: new Date().toISOString(),
    ...(context ? (redact(context) as Context) : {}),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (message: string, context?: Context) => write("info", message, context),
  warn: (message: string, context?: Context) => write("warn", message, context),
  error: (message: string, context?: Context) => write("error", message, context),
};
