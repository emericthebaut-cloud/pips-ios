/*
# Add push notification trigger on new match requests

## Purpose
When a user taps "Connect" on another player's card, a row is inserted into
the `matches` table with status = 'pending'. Previously, no push notification
was sent to the recipient — they only found out if their app was open and
realtime fired, or if the 30-second poll ran. This meant match requests were
effectively invisible to recipients who weren't actively using the app.

## Changes
1. Create a `notify_match_recipient()` trigger function that:
   - Fires AFTER INSERT on `matches`
   - Only triggers for non-group matches with status = 'pending'
   - Looks up the recipient's name (user2_id) from profiles
   - Sends a push notification to the recipient via the existing
     `send-push-notification` edge function
   - Swallows all errors so a failed push never blocks the insert

2. Create trigger `on_match_insert_push_notify` on `matches`.

## Security
- SECURITY DEFINER so it can read profiles across users.
- EXECUTE revoked from PUBLIC and anon; only the trigger can invoke it.
- Uses the same pg_http + edge function pattern as the existing
  `notify_message_recipients()` trigger.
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

  -- The recipient is user2_id (the person who needs to accept/decline)
  recipient_id := NEW.user2_id;

  -- Get sender's name
  SELECT name INTO sender_name FROM profiles WHERE id = NEW.user1_id;
  IF sender_name IS NULL THEN
    sender_name := 'Un joueur';
  END IF;

  notification_body := sender_name || ' veut jouer au backgammon avec vous !';
  edge_url := current_setting('app.supabase_url', true) || '/functions/v1/send-push-notification';

  -- Send push notification (swallow errors so push failure never blocks the match)
  BEGIN
    PERFORM http_get(
      edge_url || '?user_id=' || recipient_id::text ||
      '&title=Pips&body=' || urlencode(notification_body)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Push notification failed silently — the match is still created
    RETURN NEW;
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
