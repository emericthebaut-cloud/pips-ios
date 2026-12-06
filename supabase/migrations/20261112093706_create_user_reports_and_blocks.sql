/*
# Create user_reports and user_blocks tables

1. New Tables
- `user_reports`: stores reports filed by one user against another.
  - `id` (uuid, primary key)
  - `reporter_id` (uuid, references auth.users) — the user filing the report
  - `reported_user_id` (uuid, references auth.users) — the user being reported
  - `reason` (text) — reason for the report
  - `created_at` (timestamptz, defaults to now())
- `user_blocks`: stores block relationships so blocked users are hidden from matchmaking.
  - `id` (uuid, primary key)
  - `blocker_id` (uuid, references auth.users) — the user blocking
  - `blocked_id` (uuid, references auth.users) — the user being blocked
  - `created_at` (timestamptz, defaults to now())
  - UNIQUE constraint on (blocker_id, blocked_id) to prevent duplicate blocks

2. Security
- Enable RLS on both tables.
- Grant SELECT, INSERT, DELETE to `authenticated` (users can view their own reports/blocks, create them, and remove their own blocks).
- `user_reports`: users can INSERT reports where they are the reporter, and SELECT their own reports.
- `user_blocks`: users can INSERT blocks where they are the blocker, SELECT their own blocks, and DELETE their own blocks.
- `service_role` granted SELECT for admin dashboard access to reports.
*/

CREATE TABLE IF NOT EXISTS user_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reported_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_reports ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON user_reports TO authenticated;
GRANT SELECT ON user_reports TO service_role;

DROP POLICY IF EXISTS "select_own_reports" ON user_reports;
CREATE POLICY "select_own_reports"
ON user_reports FOR SELECT
TO authenticated
USING (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "insert_own_reports" ON user_reports;
CREATE POLICY "insert_own_reports"
ON user_reports FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = reporter_id);

CREATE TABLE IF NOT EXISTS user_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id)
);

ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON user_blocks TO authenticated;
GRANT SELECT ON user_blocks TO service_role;

DROP POLICY IF EXISTS "select_own_blocks" ON user_blocks;
CREATE POLICY "select_own_blocks"
ON user_blocks FOR SELECT
TO authenticated
USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "insert_own_blocks" ON user_blocks;
CREATE POLICY "insert_own_blocks"
ON user_blocks FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "delete_own_blocks" ON user_blocks;
CREATE POLICY "delete_own_blocks"
ON user_blocks FOR DELETE
TO authenticated
USING (auth.uid() = blocker_id);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker ON user_blocks(blocker_id);
CREATE INDEX IF NOT EXISTS idx_user_reports_reported ON user_reports(reported_user_id);