/*
# Allow tournoi alerts to use create_chouette_group

## Problem
The create_chouette_group function rejects any alert whose game_type is not
'chouette'. Tournoi mode should work exactly like chouette (manual player
selection + group conversation), so it needs the same group-creation path.

## Fix
Relax the game_type check to accept both 'chouette' and 'tournoi'.

## Security
No other changes — the creator-only and accepted-player checks remain.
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

  -- Create matches for each selected player (marked as group matches)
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
  END LOOP;

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
