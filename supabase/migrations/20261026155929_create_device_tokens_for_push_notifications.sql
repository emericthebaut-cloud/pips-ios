/*
# Create device_tokens table for push notifications

## Purpose
Stores each user's APNs (Apple Push Notification service) device token so the
send-push-notification edge function can deliver push notifications when the
app is in the background or closed.

## New Tables
- `device_tokens`
  - `id` (uuid, primary key)
  - `user_id` (uuid, references auth.users, ON DELETE CASCADE)
  - `token` (text, the APNs device token)
  - `platform` (text, 'ios' or 'android')
  - `created_at` (timestamptz, defaults to now())
  - `updated_at` (timestamptz, defaults to now())
  - Unique constraint on (user_id, token)

## Security
- RLS enabled on `device_tokens`.
- GRANT SELECT, INSERT, DELETE to `authenticated`.
- GRANT SELECT, DELETE to `service_role`.
- 3 policies: SELECT, INSERT, DELETE — all scoped to auth.uid() = user_id.
*/

CREATE TABLE IF NOT EXISTS device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL,
  platform text NOT NULL DEFAULT 'ios',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (user_id, token)
);

ALTER TABLE device_tokens ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON device_tokens TO authenticated;
GRANT SELECT, DELETE ON device_tokens TO service_role;

DROP POLICY IF EXISTS "select_own_device_tokens" ON device_tokens;
CREATE POLICY "select_own_device_tokens" ON device_tokens FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_device_tokens" ON device_tokens;
CREATE POLICY "insert_own_device_tokens" ON device_tokens FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_device_tokens" ON device_tokens;
CREATE POLICY "delete_own_device_tokens" ON device_tokens FOR DELETE
  TO authenticated USING (auth.uid() = user_id);