/*
# Create admin_broadcasts table

1. New Tables
- `admin_broadcasts`
  - `id` (uuid, primary key)
  - `sender_id` (uuid, not null, references auth.users) — the admin who sent the message
  - `text` (text, not null) — the broadcast message content
  - `created_at` (timestamptz, default now())

2. Security
- Enable RLS on `admin_broadcasts`.
- GRANT SELECT to `authenticated` so all signed-in users can read broadcasts.
- GRANT INSERT to `authenticated` — RLS policy restricts inserts to the admin email only.
- INSERT policy: only emericthebaut@gmail.com can insert.
- No UPDATE or DELETE — broadcasts are permanent.
- Add to realtime publication so users see new broadcasts instantly.

3. Important Notes
- Only the admin user (emericthebaut@gmail.com) can send broadcast messages.
- All authenticated users can read all broadcasts.
- Broadcasts appear as a special read-only conversation in every user's chat list.
*/

CREATE TABLE IF NOT EXISTS admin_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admin_broadcasts ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON admin_broadcasts TO authenticated;
GRANT INSERT ON admin_broadcasts TO authenticated;

DROP POLICY IF EXISTS "read_all_broadcasts" ON admin_broadcasts;
CREATE POLICY "read_all_broadcasts"
ON admin_broadcasts FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_admin_only_broadcasts" ON admin_broadcasts;
CREATE POLICY "insert_admin_only_broadcasts"
ON admin_broadcasts FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM auth.users
    WHERE auth.users.id = auth.uid()
    AND auth.users.email = 'emericthebaut@gmail.com'
  )
);

-- Add to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE admin_broadcasts;
