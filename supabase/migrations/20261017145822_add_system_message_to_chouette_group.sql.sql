/*
# Add system message when chouette group is formed

## Problem
When the creator forms a chouette group, the group conversation is created but empty.
Participants open it and see a blank conversation with no context.

## Fix
Insert a system message into the group conversation announcing the group formation.
This gives all participants context and signals the creator should start the discussion.

## Changes
- Modify create_chouette_group to INSERT a system message after creating the group conversation
- The system message uses sender_id = '00000000-0000-0000-0000-000000000000' (system marker)
- The message text references the alert's game info so participants see what the group is about
*/

CREATE OR REPLACE FUNCTION create_chouette_group(p_alert_id uuid, p_player_ids uuid[])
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

  -- Insert a system message announcing the group formation
  INSERT INTO messages (group_conversation_id, sender_id, text)
  VALUES (
    v_group_id,
    '00000000-0000-0000-0000-000000000000',
    COALESCE('Groupe formé pour: ' || v_alert.message, 'Groupe formé ! À vous de jouer.')
  );

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
