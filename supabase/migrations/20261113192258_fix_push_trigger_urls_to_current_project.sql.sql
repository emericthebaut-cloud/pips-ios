-- Fix hardcoded edge function URLs in push notification triggers
-- They were pointing to tvbbgjnfmxocsgwvpmjh (old project) instead of esiulooylfbsmvxcynzq

CREATE OR REPLACE FUNCTION public.notify_message_recipients()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
      edge_url := 'https://esiulooylfbsmvxcynzq.supabase.co/functions/v1/send-push-notification';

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
$function$;

CREATE OR REPLACE FUNCTION public.notify_match_recipient()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
      edge_url := 'https://esiulooylfbsmvxcynzq.supabase.co/functions/v1/send-push-notification';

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
$function$;

CREATE OR REPLACE FUNCTION public.notify_broadcast_recipients()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
  edge_url := 'https://esiulooylfbsmvxcynzq.supabase.co/functions/v1/send-push-notification';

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
$function$;
