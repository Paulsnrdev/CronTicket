-- Deny-all for the Supabase Data API, like every other table (see 0002_guards.sql).
ALTER TABLE "event_staff_invites" ENABLE ROW LEVEL SECURITY;
