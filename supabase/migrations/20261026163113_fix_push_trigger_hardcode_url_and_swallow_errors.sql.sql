-- Fix: the push notification trigger was failing because app.supabase_url
-- was not set, producing an invalid edge function URL. The HTTP call raised
-- an exception which rolled back the message INSERT — so messages stopped
-- passing. We hardcode the project URL and wrap the HTTP call in a
-- BEGIN/EXCEPTION block so a push failure never blocks message delivery.

CREATE OR REPLACE FUNCTION notify_message_recipients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sender_id uuid;
  recipient_id uuid;
  match_recipient uuid;
  group_recipient uuid;
  msg_text text;
  sender_name text;
  notification_body text;
  edge_url text;
BEGIN
  -- Skip system messages
  IF NEW.text LIKE '__system__::%' THEN
    RETURN NEW;
  END IF;

  sender_id := NEW.sender_id;
  msg_text := NEW.text;

  -- Truncate long messages for the notification preview
  IF char_length(msg_text) > 100 THEN
    msg_text := left(msg_text, 97) || '...';
  END IF;

  -- Get sender's name
  SELECT name INTO sender_name FROM profiles WHERE id = sender_id;
  IF sender_name IS NULL THEN
    sender_name := 'Pips';
  END IF;

  notification_body := sender_name || ': ' || msg_text;
  edge_url := 'https://tvbbgjnfmxocsgwvpmjh.supabase.co/functions/v1/send-push-notification';

  -- For 1v1 messages (match_id is set)
  IF NEW.match_id IS NOT NULL THEN
    SELECT CASE
      WHEN m.user1_id = sender_id THEN m.user2_id
      ELSE m.user1_id
    END INTO match_recipient
    FROM matches m
    WHERE m.id = NEW.match_id;

    IF match_recipient IS NOT NULL AND match_recipient != sender_id THEN
      BEGIN
        PERFORM http_get(
          edge_url || '?user_id=' || match_recipient::text ||
          '&title=Pips&body=' || urlencode(notification_body)
        );
      EXCEPTION WHEN OTHERS THEN
        -- Never let a push failure block the message insert
      END;
    END IF;
  END IF;

  -- For group messages (group_conversation_id is set)
  IF NEW.group_conversation_id IS NOT NULL THEN
    FOR group_recipient IN
      SELECT user_id FROM group_conversation_participants
      WHERE group_conversation_id = NEW.group_conversation_id
        AND user_id != sender_id
        AND left_at IS NULL
    LOOP
      BEGIN
        PERFORM http_get(
          edge_url || '?user_id=' || group_recipient::text ||
          '&title=Pips&body=' || urlencode(notification_body)
        );
      EXCEPTION WHEN OTHERS THEN
        -- Never let a push failure block the message insert
      END;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION notify_message_recipients() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_message_insert_push_notify ON messages;
CREATE TRIGGER on_message_insert_push_notify
  AFTER INSERT ON messages
  FOR EACH ROW
  EXECUTE FUNCTION notify_message_recipients();