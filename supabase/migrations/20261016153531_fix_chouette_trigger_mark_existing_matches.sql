/*
# Fix chouette trigger: mark pre-existing pending matches as group matches

## Problem
When a responder accepts a chouette flash alert from the Chats tab (via handleAcceptMatch),
the app creates a pending match with flash_alert_id but WITHOUT is_group_match = true.
When the trigger later fires (on flash_response insert/update) and creates the group,
it checks IF NOT EXISTS before creating its own match — but the pre-existing pending match
is already there, so the trigger skips it. That pending match remains with is_group_match = false
and shows up as an individual conversation in the Chats tab.

## Fix
Update the trigger function: when the group forms, also UPDATE any existing matches
linked to this flash_alert_id to set is_group_match = true. This ensures ALL matches
for this alert are properly marked as group matches and filtered out of the 1v1 list.
*/

CREATE OR REPLACE FUNCTION auto_create_chouette_group()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_alert flash_alerts%ROWTYPE;
  v_accepted_count integer;
  v_total integer;
  v_group_id uuid;
  v_responder_id uuid;
BEGIN
  SELECT * INTO v_alert FROM flash_alerts WHERE id = NEW.flash_alert_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF v_alert.game_type != 'chouette' THEN RETURN NEW; END IF;

  SELECT id INTO v_group_id FROM group_conversations WHERE flash_alert_id = v_alert.id;
  IF FOUND THEN RETURN NEW; END IF;

  SELECT COUNT(*) INTO v_accepted_count
  FROM flash_responses
  WHERE flash_alert_id = v_alert.id AND status = 'accepted';

  v_total := v_accepted_count + 1;

  IF v_total >= v_alert.players_needed THEN
    INSERT INTO group_conversations (flash_alert_id, created_by)
    VALUES (v_alert.id, v_alert.creator_id)
    RETURNING id INTO v_group_id;

    FOR v_responder_id IN
      SELECT responder_id FROM flash_responses
      WHERE flash_alert_id = v_alert.id AND status = 'accepted'
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM matches
        WHERE flash_alert_id = v_alert.id
        AND user2_id = v_responder_id
      ) THEN
        INSERT INTO matches (user1_id, user2_id, status, flash_alert_id, is_group_match)
        VALUES (v_alert.creator_id, v_responder_id, 'accepted', v_alert.id, true);
      END IF;
    END LOOP;

    -- Mark any pre-existing matches for this alert as group matches
    UPDATE matches
    SET is_group_match = true, status = 'accepted'
    WHERE flash_alert_id = v_alert.id AND is_group_match = false;
  END IF;

  RETURN NEW;
END;
$$;
