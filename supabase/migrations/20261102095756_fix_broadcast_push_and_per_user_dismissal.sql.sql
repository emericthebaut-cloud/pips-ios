/*
# Fix broadcast push trigger (missing secret) + add per-user dismissal

1. Fix push trigger
- The notify_broadcast_recipients() function was not passing the `secret` query
  parameter required by the send-push-notification edge function, causing every
  push call to return 403 Unauthorized.
- Now reads the secret from app_secrets (same pattern as notify_message_recipients).

2. New table: dismissed_broadcasts
- Tracks which broadcasts each user has dismissed (hidden from their view).
- Each user can individually dismiss broadcasts without affecting other users.
- Columns: user_id, broadcast_id, dismissed_at.
- RLS: users can only see/insert/delete their own dismissal records.

3. Revoke global DELETE from admin_broadcasts
- The previous migration granted DELETE to all authenticated users, which would
  remove a broadcast for everyone. Now broadcasts are only dismissed per-user.
- DELETE grant and policy are removed.
*/
CREATE OR REPLACE FUNCTION notify_broadcast_recipients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sender_id uuid;
  msg_text text;
  sender_name text;
  notification_body text;
  edge_url text;
  recipient_id uuid;
  webhook_secret text;
BEGIN
  sender_id := NEW.sender_id;
  msg_text := NEW.text;

  IF char_length(msg_text) > 100 THEN
    msg_text := left(msg_text, 97) || '...';
  END IF;

  SELECT name INTO sender_name FROM profiles WHERE id = sender_id;
  IF sender_name IS NULL THEN
    sender_name := 'Admin';
  END IF;

  notification_body := sender_name || ': ' || msg_text;
  edge_url := 'https://tvbbgjnfmxocsgwvpmjh.supabase.co/functions/v1/send-push-notification';

  SELECT value INTO webhook_secret FROM app_secrets WHERE key = 'push_webhook_secret';

  FOR recipient_id IN
    SELECT DISTINCT user_id FROM device_tokens WHERE user_id != sender_id
  LOOP
    BEGIN
      PERFORM http_get(
        edge_url || '?user_id=' || recipient_id::text ||
        '&title=Pips%20Annonce&body=' || urlencode(notification_body) ||
        '&secret=' || COALESCE(webhook_secret, '')
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION notify_broadcast_recipients() FROM PUBLIC, anon;

-- Remove global delete from admin_broadcasts — broadcasts are now dismissed per-user
REVOKE DELETE ON admin_broadcasts FROM authenticated;
DROP POLICY IF EXISTS "delete_any_broadcasts" ON admin_broadcasts;

-- Create dismissed_broadcasts table
CREATE TABLE IF NOT EXISTS dismissed_broadcasts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  broadcast_id uuid NOT NULL REFERENCES admin_broadcasts(id) ON DELETE CASCADE,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, broadcast_id)
);

ALTER TABLE dismissed_broadcasts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON dismissed_broadcasts TO authenticated;

DROP POLICY IF EXISTS "select_own_dismissed" ON dismissed_broadcasts;
CREATE POLICY "select_own_dismissed"
ON dismissed_broadcasts FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_dismissed" ON dismissed_broadcasts;
CREATE POLICY "insert_own_dismissed"
ON dismissed_broadcasts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_dismissed" ON dismissed_broadcasts;
CREATE POLICY "delete_own_dismissed"
ON dismissed_broadcasts FOR DELETE
TO authenticated
USING (auth.uid() = user_id);