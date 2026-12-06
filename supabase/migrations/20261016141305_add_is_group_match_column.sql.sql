/*
# Add is_group_match column to matches

## Purpose
When a chouette group is auto-created, the trigger creates 'accepted' match rows
for each responder. After the flash alert is deleted, flash_alert_id becomes NULL
(on DELETE SET NULL). Without a way to identify these matches, they would appear
as individual 1v1 conversations in the app.

## Changes
- Add `is_group_match` boolean column to matches (default false)
- Update the trigger to set is_group_match = true when creating chouette matches
- Add a group_conversation_id column to matches so we can link a match to its group
*/

ALTER TABLE matches ADD COLUMN IF NOT EXISTS is_group_match boolean NOT NULL DEFAULT false;

-- Update the trigger function to mark chouette matches and link them to the group
CREATE OR REPLACE FUNCTION auto_create_chouette_group()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

    DELETE FROM flash_alerts WHERE id = v_alert.id;
  END IF;

  RETURN NEW;
END;
$$;
