/*
# Wrap entire match push trigger in exception handler

## Problem
The `notify_match_recipient()` trigger function has SQL statements
(`SELECT name FROM profiles`, `SELECT value FROM app_secrets`) that run
OUTSIDE the exception handler. If any of these fail, the exception
propagates and rolls back the match INSERT — meaning the recipient
never gets the match request at all.

## Fix
Move the entire function body inside the `BEGIN ... EXCEPTION WHEN
OTHERS THEN RETURN NEW; END` block so NO error in the trigger can ever
block a match insert. The push notification is best-effort; the match
must always be created.

## Security
- SECURITY DEFINER unchanged.
- EXECUTE remains revoked from PUBLIC and anon.
*/

CREATE OR REPLACE FUNCTION notify_match_recipient()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF NEW.status != 'pending' OR NEW.is_group_match = true THEN
      RETURN NEW;
    END IF;

    DECLARE
      recipient_id uuid;
      sender_name text;
      notification_body text;
      edge_url text;
      webhook_secret text;
    BEGIN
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

      PERFORM http_get(
        edge_url || '?user_id=' || recipient_id::text ||
        '&title=Pips&body=' || urlencode(notification_body) ||
        '&secret=' || webhook_secret ||
        '&type=match_request'
      );
    END;
  EXCEPTION WHEN OTHERS THEN
    NULL;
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
