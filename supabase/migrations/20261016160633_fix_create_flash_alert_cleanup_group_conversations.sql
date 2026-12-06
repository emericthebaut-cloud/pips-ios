/*
# Fix create_flash_alert to clean up old group conversations and all old matches
*/

DROP FUNCTION IF EXISTS create_flash_alert(text, text, text, integer, text);

CREATE FUNCTION create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
  v_old_ids uuid[];
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT array_agg(id) INTO v_old_ids FROM flash_alerts WHERE creator_id = v_caller_id;
  IF v_old_ids IS NOT NULL THEN
    DELETE FROM group_conversations WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM matches WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM flash_responses WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM flash_alerts WHERE id = ANY(v_old_ids);
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_flash_alert(text, text, text, integer, text) TO anon, authenticated;
