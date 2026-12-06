/*
# Fix: replace old flash alert before inserting new one

1. Problem
- A unique constraint on creator_id prevents a user from having more than one
  flash alert at a time. The previous migration removed the old-alert cleanup
  from the function, so inserting a new alert while an old one exists fails
  with "duplicate key value violates unique constraint".

2. Changes
- Update create_flash_alert to delete the caller's previous alert (and its
  responses + pending matches) before inserting the new one.
- Keep the unique constraint as a backstop.
- No cooldown — users can broadcast freely.
*/

CREATE OR REPLACE FUNCTION public.create_flash_alert(
  p_message text,
  p_venue text DEFAULT '',
  p_game_time text DEFAULT '',
  p_players_needed int DEFAULT 2,
  p_game_type text DEFAULT '1v1'
)
RETURNS uuid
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

  -- Delete caller's previous alert and its dependencies
  SELECT array_agg(id) INTO v_old_ids FROM flash_alerts WHERE creator_id = v_caller_id;
  IF v_old_ids IS NOT NULL THEN
    DELETE FROM flash_responses WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM matches WHERE flash_alert_id = ANY(v_old_ids) AND status = 'pending';
    DELETE FROM flash_alerts WHERE id = ANY(v_old_ids);
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
