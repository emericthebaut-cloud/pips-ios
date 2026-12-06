-- Allow multiple simultaneous flash alerts per user.
-- Previously a UNIQUE index on creator_id + cleanup logic in create_flash_alert
-- forced every new alert to delete the previous one. Users want several alerts
-- to coexist (e.g. a 1v1 now + a tournoi tomorrow).

DROP INDEX IF EXISTS flash_alerts_creator_unique;

DROP FUNCTION IF EXISTS create_flash_alert(
  p_message text, p_venue text, p_game_time text, p_players_needed integer, p_game_type text, p_radius_km integer
);

CREATE FUNCTION create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5))
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
