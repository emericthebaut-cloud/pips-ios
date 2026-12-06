/*
# Track group participants in group_conversation_participants on creation

## Problem
When create_chouette_group forms a group, it creates the conversation and
matches, but never inserts rows into group_conversation_participants. The
frontend currently derives participants from flash_responses linked to the
alert. But after forming the group, the alert is deleted (to clean up
non-selected players), which cascades and deletes all flash_responses —
leaving zero participants visible (only the creator shows up).

## Fix
1. create_chouette_group now inserts a row into
   group_conversation_participants for the creator AND every selected
   player, so membership is tracked independently of the flash_alert.
2. Non-selected players' flash_responses are deleted BEFORE the alert is
   deleted (they were already deleted explicitly, but now we also keep
   selected players' responses until after participant rows are inserted).
3. The alert is deleted last — cascade cleanup removes remaining
   flash_responses, but participant rows survive because they reference
   group_conversations, not flash_alerts.

## Security
No RLS changes. The function is SECURITY DEFINER and creator-only.
GRANT EXECUTE unchanged.
*/

DROP FUNCTION IF EXISTS create_chouette_group(uuid, uuid[]);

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
  IF v_alert.game_type NOT IN ('chouette', 'tournoi') THEN RAISE EXCEPTION 'Not a group alert'; END IF;

  -- Check no group already exists for this alert
  SELECT id INTO v_group_id FROM group_conversations WHERE flash_alert_id = p_alert_id;
  IF FOUND THEN RETURN v_group_id; END IF;

  -- Create the group conversation
  INSERT INTO group_conversations (flash_alert_id, created_by)
  VALUES (p_alert_id, v_alert.creator_id)
  RETURNING id INTO v_group_id;

  -- Insert the creator as a participant
  INSERT INTO group_conversation_participants (group_conversation_id, user_id)
  VALUES (v_group_id, v_alert.creator_id)
  ON CONFLICT (group_conversation_id, user_id) DO NOTHING;

  -- Create matches and participant rows for each selected player
  FOREACH v_pid IN ARRAY p_player_ids LOOP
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

    -- Track as group participant
    INSERT INTO group_conversation_participants (group_conversation_id, user_id)
    VALUES (v_group_id, v_pid)
    ON CONFLICT (group_conversation_id, user_id) DO NOTHING;
  END LOOP;

  -- Remove flash_responses from players who accepted but were NOT selected
  DELETE FROM flash_responses
  WHERE flash_alert_id = p_alert_id
    AND status = 'accepted'
    AND responder_id != ALL(p_player_ids);

  -- Delete any matches for non-selected players (safety cleanup)
  DELETE FROM matches
  WHERE flash_alert_id = p_alert_id
    AND is_group_match = true
    AND user2_id != ALL(p_player_ids);

  -- Delete the flash alert so it disappears from everyone's feed.
  -- Cascade removes remaining flash_responses, but group_conversation_participants
  -- survive because they reference group_conversations (still exists), not flash_alerts.
  DELETE FROM flash_alerts WHERE id = p_alert_id;

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
