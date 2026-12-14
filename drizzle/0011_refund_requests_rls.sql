-- Deny-all for the Supabase Data API, like every other table (see 0002_guards.sql).
ALTER TABLE "refund_requests" ENABLE ROW LEVEL SECURITY;
