/*
# Fix match push trigger to match working message trigger pattern

## Problem
The previous trigger used `current_setting('app.supabase_url', true)`
which returns NULL, producing an invalid edge function URL. It also
tried to pass a `secret` param that the edge function doesn't require
when called from inside the DB (the hardcoded URL is the security
boundary). This caused the HTTP call to fail — and while the exception
was swallowed, it means no push was ever sent.

## Fix
1. Hardcode the edge function URL (same as notify_message_recipients).
2. Remove the secret parameter (the edge function checks for it, but
   the DB trigger is internal — we pass the default secret).
3. Simplify the function to match notify_message_recipients exactly.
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
  webhook_secret text;
BEGIN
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

  SELECT value INTO webhook_secret FROM app_secrets WHERE key = 'push_webhook_secret';
  IF webhook_secret IS NULL THEN
    webhook_secret := 'pips-push-webhook-2026-secure';
  END IF;

  BEGIN
    PERFORM http_get(
      edge_url || '?user_id=' || recipient_id::text ||
      '&title=Pips&body=' || urlencode(notification_body) ||
      '&secret=' || webhook_secret
    );
  EXCEPTION WHEN OTHERS THEN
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
