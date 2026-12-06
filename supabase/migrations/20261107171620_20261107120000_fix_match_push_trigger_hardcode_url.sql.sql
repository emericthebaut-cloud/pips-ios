/*
# Fix match push notification trigger — hardcode URL and swallow errors

## Purpose
The previous migration used `current_setting('app.supabase_url', true)` to
build the edge function URL. That setting is not set, producing an invalid
URL. The `http_get` call then raised an exception. Although the function
had a BEGIN/EXCEPTION block, the exception handling was not working correctly
because `urlencode` may also fail on certain characters.

## Changes
1. Hardcode the edge function URL (same as the message trigger fix).
2. Ensure the BEGIN/EXCEPTION block properly swallows ALL errors.
*/

CREATE OR REPLACE FUNCTION notify_match_recipient()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recipient_id uuid;
  sender_name text;
  notification_body text;
  edge_url text;
BEGIN
  -- Only notify on pending (non-group) match requests
  IF NEW.status != 'pending' OR NEW.is_group_match = true THEN
    RETURN NEW;
  END IF;

  recipient_id := NEW.user2_id;

  SELECT name INTO sender_name FROM profiles WHERE id = NEW.user1_id;
  IF sender_name IS NULL THEN
    sender_name := 'Un joueur';
  END IF;

  notification_body := sender_name || ' veut jouer au backgammon avec vous !';
  edge_url := 'https://tvbbgjnfmxocsgwvpmjh.supabase.co/functions/v1/send-push-notification';

  BEGIN
    PERFORM http_get(
      edge_url || '?user_id=' || recipient_id::text ||
      '&title=Pips&body=' || urlencode(notification_body)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Never let a push failure block the match insert
  END;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION notify_match_recipient() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_match_insert_push_notify ON matches;
CREATE TRIGGER on_match_insert_push_notify
  AFTER INSERT ON matches
  FOR EACH ROW
  EXECUTE FUNCTION notify_match_recipient();
