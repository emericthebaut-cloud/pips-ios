/*
# Fix chouette trigger: don't delete flash alert

## Problem
The trigger auto_create_chouette_group() deletes the flash alert after creating
the group conversation. But group_conversations.flash_alert_id has a NOT NULL
constraint with ON DELETE SET NULL foreign key. When the alert is deleted,
Postgres tries to SET NULL the flash_alert_id in group_conversations, which
violates NOT NULL and causes the entire INSERT to fail with an error. This means
flash_responses INSERT is rolled back — the responder's "Je suis partant" click
does nothing.

## Fix
Remove the `DELETE FROM flash_alerts` from the trigger. The app already filters
out alerts that have a group conversation (alertsWithGroup check), so the alert
will be hidden from the UI automatically. The flash_alert_id in
group_conversations remains valid.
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
    -- Note: we no longer DELETE the flash alert here.
    -- The app hides alerts that already have a group conversation.
    -- This avoids the ON DELETE SET NULL vs NOT NULL conflict on group_conversations.
  END IF;

  RETURN NEW;
END;
$$;
