/*
# Fix system message sender_id FK violation

## Problem
The create_chouette_group function inserts a system message with sender_id = '00000000-0000-0000-0000-000000000000'.
But messages.sender_id has a foreign key to auth.users(id), so the insert fails with:
"insert or update on table "messages" violates foreign key constraint "messages_sender_id_fkey""

## Fix
Use the creator's user ID as the sender_id (they are in auth.users) and prefix the message
text with "__system__::" so the frontend can identify it as a system message and render it
with the system bubble style instead of a user message.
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

  -- Insert a system message (use creator's ID to satisfy FK, prefix text for frontend identification)
  INSERT INTO messages (group_conversation_id, sender_id, text)
  VALUES (
    v_group_id,
    v_alert.creator_id,
    '__system__::' || COALESCE('Groupe formé pour: ' || v_alert.message, 'Groupe formé ! À vous de jouer.')
  );

  RETURN v_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) TO authenticated;
