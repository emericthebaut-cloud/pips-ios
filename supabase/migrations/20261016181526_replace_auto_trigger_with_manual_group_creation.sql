/*
# Replace auto trigger with manual group creation for chouette

## Problem
The auto trigger created the group conversation as soon as enough players accepted.
The user wants the sender to manually choose which players to include.

## Fix
1. Drop the auto trigger and function
2. Create a SECURITY DEFINER function create_chouette_group(p_alert_id, p_player_ids)
   that the creator calls with their chosen players
*/

DROP TRIGGER IF EXISTS trigger_auto_create_chouette_group ON flash_responses;
DROP FUNCTION IF EXISTS auto_create_chouette_group();

CREATE FUNCTION create_chouette_group(p_alert_id uuid, p_player_ids uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert flash_alerts%ROWTYPE;
  v_group_id uuid;
  v_pid uuid;
BEGIN
  SELECT * INTO v_alert FROM flash_alerts WHERE id = p_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alert not found'; END IF;
  IF v_alert.creator_id != auth.uid() THEN RAISE EXCEPTION 'Only the creator can form the group'; END IF;
  IF v_alert.game_type != 'chouette' THEN RAISE EXCEPTION 'Not a chouette alert'; END IF;

  -- Check no group already exists for this alert
  SELECT id INTO v_group_id FROM group_conversations WHERE flash_alert_id = p_alert_id;
  IF FOUND THEN RETURN v_group_id; END IF;

  -- Create the group conversation
  INSERT INTO group_conversations (flash_alert_id, created_by)
  VALUES (p_alert_id, v_alert.creator_id)
  RETURNING id INTO v_group_id;

  -- Create matches for each selected player (marked as group matches)
  FOREACH v_pid IN ARRAY p_player_ids LOOP
    -- Verify the player has accepted the alert
    IF NOT EXISTS (
      SELECT 1 FROM flash_responses
      WHERE flash_alert_id = p_alert_id AND responder_id = v_pid AND status = 'accepted'
    ) THEN
      RAISE EXCEPTION 'Player % has not accepted this alert', v_pid;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM matches
      WHERE flash_alert_id = p_alert_id AND user2_id = v_pid
    ) THEN
      INSERT INTO matches (user1_id, user2_id, status, flash_alert_id, is_group_match)
      VALUES (v_alert.creator_id, v_pid, 'accepted', p_alert_id, true);
    END IF;
  END LOOP;

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
