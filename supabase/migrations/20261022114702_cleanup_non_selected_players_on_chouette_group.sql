/*
# Clean up non-selected players when forming a chouette/tournoi group

## Problem
When the organizer clicks "Former le groupe" in chouette or tournoi mode,
`create_chouette_group` creates the group conversation and matches for the
selected players, but non-selected players who had accepted the alert are
left hanging: their flash_responses stay "accepted" and the alert remains
visible. They never get a match or conversation.

## Fix
After creating the group, the function now:
1. Deletes flash_responses from players who accepted but were NOT selected.
2. Deletes the flash_alert itself so it disappears from the feed for everyone.
3. Deletes any matches linked to the alert for non-selected players (safety).

Selected players keep their accepted response and their group match. The
group conversation and its messages are preserved (they reference the
group_conversation, not the alert directly).

## Security
No RLS changes. The function is SECURITY DEFINER, already restricted to
the alert creator via `auth.uid()` check. GRANT EXECUTE unchanged.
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

  -- Delete the flash alert so it disappears from everyone's feed
  DELETE FROM flash_alerts WHERE id = p_alert_id;

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
