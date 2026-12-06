/*
# Recreate push notification trigger on matches (non-blocking)

## Purpose
The previous trigger was dropped (migration 20261107172336) to prevent
insert failures. The frontend now sends the push as well, but we also
restore the DB trigger as a fallback so recipients are notified even
when the frontend fetch fails. All errors are swallowed so a failed
push NEVER blocks the match insert.

## Changes
1. Recreate `notify_match_recipient()` SECURITY DEFINER function.
2. Recreate `on_match_insert_push_notify` trigger AFTER INSERT on matches.
3. Revoke EXECUTE from PUBLIC and anon.

## Security
- SECURITY DEFINER so it can read profiles across users.
- EXECUTE revoked from PUBLIC and anon; only the trigger can invoke it.
- Uses the same pg_http + edge function pattern as the message push trigger.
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

  SELECT value INTO webhook_secret FROM app_secrets WHERE key = 'push_webhook_secret';
  IF webhook_secret IS NULL THEN
    webhook_secret := 'pips-push-webhook-2026-secure';
  END IF;

  edge_url := current_setting('app.supabase_url', true) || '/functions/v1/send-push-notification';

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
