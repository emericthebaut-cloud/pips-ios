/*
# Allow all users to delete broadcasts + add push notification trigger for broadcasts

1. Changes to admin_broadcasts
- GRANT DELETE on admin_broadcasts TO authenticated (previously only SELECT + INSERT).
- New DELETE policy: any authenticated user can delete any broadcast row.
- This lets both the admin and any player remove broadcast messages.

2. Push notification trigger
- New function notify_broadcast_recipients() that fires AFTER INSERT on admin_broadcasts.
- Sends a push notification to every user except the sender via the existing
  send-push-notification edge function, using the same http_get + urlencode pattern
  as the existing message push trigger.
- SECURITY DEFINER so it can read all profiles + device_tokens via service role.
- Errors are swallowed so a push failure never blocks the broadcast insert.

3. Security changes
- GRANT DELETE on admin_broadcasts to authenticated.
- DROP/CREATE DELETE policy (idempotent).
- REVOKE EXECUTE on the new function from PUBLIC + anon.
*/

-- 1. Allow all authenticated users to delete broadcasts
GRANT DELETE ON admin_broadcasts TO authenticated;

DROP POLICY IF EXISTS "delete_any_broadcasts" ON admin_broadcasts;
CREATE POLICY "delete_any_broadcasts"
ON admin_broadcasts FOR DELETE
TO authenticated
USING (true);

-- 2. Push notification trigger for broadcasts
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

  -- Send push to every user with a device token, except the sender
  FOR recipient_id IN
    SELECT DISTINCT user_id FROM device_tokens WHERE user_id != sender_id
  LOOP
    BEGIN
      PERFORM http_get(
        edge_url || '?user_id=' || recipient_id::text ||
        '&title=Pips%20Annonce&body=' || urlencode(notification_body)
      );
    EXCEPTION WHEN OTHERS THEN
      -- Never let a push failure block the broadcast insert
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION notify_broadcast_recipients() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_broadcast_insert_push_notify ON admin_broadcasts;
CREATE TRIGGER on_broadcast_insert_push_notify
  AFTER INSERT ON admin_broadcasts
  FOR EACH ROW
  EXECUTE FUNCTION notify_broadcast_recipients();