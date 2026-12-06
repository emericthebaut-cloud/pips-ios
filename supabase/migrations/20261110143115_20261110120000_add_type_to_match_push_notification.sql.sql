/*
# Add type=match_request to match push notifications

## Problem
When a player likes another player, a push notification is sent saying
"X veut jouer au backgammon avec vous!". But the notification doesn't
carry a type, so the app can't distinguish it from a chat message
notification. When the user taps it, the app opens on the Chats tab
instead of the Joueurs (players) tab where match requests are shown.

## Changes
- Update `notify_match_recipient()` to append `&type=match_request` to
  the push notification URL so the edge function includes it in the
  APNs payload.
- The edge function already reads the `type` query param and includes
  it in the JSON payload sent to APNs.
- The frontend's push notification tap handler reads this `type` and
  navigates to the Joueurs tab when it's `match_request`.

## Security
- No new tables or policies.
- SECURITY DEFINER function unchanged in scope; only the URL string
  is modified.
- EXECUTE remains revoked from PUBLIC and anon.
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
      '&secret=' || webhook_secret ||
      '&type=match_request'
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
