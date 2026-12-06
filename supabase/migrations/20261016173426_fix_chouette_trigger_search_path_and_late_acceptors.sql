/*
# Fix chouette trigger: always sync matches, add search_path, handle late acceptors

## Problems
1. The trigger function lacks SET search_path — can cause silent failures
2. Once the group conversation exists, the trigger returns early without creating
   matches for responders who accept after the group was formed
3. Orphaned group conversations with null flash_alert_id can appear

## Fix
- Add SET search_path = public
- Always sync matches for ALL accepted responders when the group exists
- Only create the group conversation once, but always update matches
*/
DROP TRIGGER IF EXISTS trigger_auto_create_chouette_group ON flash_responses;
DROP FUNCTION IF EXISTS auto_create_chouette_group();

CREATE FUNCTION auto_create_chouette_group()
RETURNS trigger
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

  SELECT COUNT(*) INTO v_accepted_count
  FROM flash_responses
  WHERE flash_alert_id = v_alert.id AND status = 'accepted';

  v_total := v_accepted_count + 1;

  IF v_total >= v_alert.players_needed THEN
    -- Create group conversation if it doesn't exist yet
    IF v_group_id IS NULL THEN
      INSERT INTO group_conversations (flash_alert_id, created_by)
      VALUES (v_alert.id, v_alert.creator_id)
      RETURNING id INTO v_group_id;
    END IF;

    -- Always sync matches for ALL accepted responders (handles late acceptors)
    FOR v_responder_id IN
      SELECT responder_id FROM flash_responses
      WHERE flash_alert_id = v_alert.id AND status = 'accepted'
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM matches
        WHERE flash_alert_id = v_alert.id AND user2_id = v_responder_id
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

CREATE TRIGGER trigger_auto_create_chouette_group
AFTER INSERT OR UPDATE ON flash_responses
FOR EACH ROW EXECUTE FUNCTION auto_create_chouette_group();
