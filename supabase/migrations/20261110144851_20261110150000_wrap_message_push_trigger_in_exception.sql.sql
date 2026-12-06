/*
# Wrap message push trigger in full exception handler

## Problem
The `notify_message_recipients()` trigger function has SQL statements
(`SELECT name FROM profiles`, `SELECT value FROM app_secrets`) that run
OUTSIDE the exception handler. If any of these fail, the exception
propagates and rolls back the message INSERT — meaning the recipient
never gets the message.

## Fix
Move the entire function body inside a `BEGIN ... EXCEPTION WHEN
OTHERS THEN NULL; END` block so NO error in the trigger can ever block
a message insert. The push notification is best-effort.

## Security
- SECURITY DEFINER unchanged.
- EXECUTE remains revoked from PUBLIC and anon.
*/

CREATE OR REPLACE FUNCTION notify_message_recipients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF NEW.text LIKE '__system__::%' THEN
      RETURN NEW;
    END IF;

    DECLARE
      sender_id uuid;
      match_recipient uuid;
      group_recipient uuid;
      msg_text text;
      sender_name text;
      notification_body text;
      edge_url text;
      webhook_secret text;
    BEGIN
      sender_id := NEW.sender_id;
      msg_text := NEW.text;

      IF char_length(msg_text) > 100 THEN
        msg_text := left(msg_text, 97) || '...';
      END IF;

      SELECT name INTO sender_name FROM profiles WHERE id = sender_id;
      IF sender_name IS NULL THEN
        sender_name := 'Pips';
      END IF;

      notification_body := sender_name || ': ' || msg_text;
      edge_url := 'https://tvbbgjnfmxocsgwvpmjh.supabase.co/functions/v1/send-push-notification';

      SELECT value INTO webhook_secret FROM app_secrets WHERE key = 'push_webhook_secret';

      IF NEW.match_id IS NOT NULL THEN
        SELECT CASE
          WHEN m.user1_id = sender_id THEN m.user2_id
          ELSE m.user1_id
        END INTO match_recipient
        FROM matches m WHERE m.id = NEW.match_id;

        IF match_recipient IS NOT NULL AND match_recipient != sender_id THEN
          BEGIN
            PERFORM http_get(
              edge_url || '?user_id=' || match_recipient::text ||
              '&title=Pips&body=' || urlencode(notification_body) ||
              '&secret=' || COALESCE(webhook_secret, '')
            );
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END IF;
      END IF;

      IF NEW.group_conversation_id IS NOT NULL THEN
        FOR group_recipient IN
          SELECT user_id FROM group_conversation_participants
          WHERE group_conversation_id = NEW.group_conversation_id
          AND user_id != sender_id AND left_at IS NULL
        LOOP
          BEGIN
            PERFORM http_get(
              edge_url || '?user_id=' || group_recipient::text ||
              '&title=Pips&body=' || urlencode(notification_body) ||
              '&secret=' || COALESCE(webhook_secret, '')
            );
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END LOOP;
      END IF;
    END;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION notify_message_recipients() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_message_insert_push_notify ON messages;
CREATE TRIGGER on_message_insert_push_notify
  AFTER INSERT ON messages
  FOR EACH ROW
  EXECUTE FUNCTION notify_message_recipients();
