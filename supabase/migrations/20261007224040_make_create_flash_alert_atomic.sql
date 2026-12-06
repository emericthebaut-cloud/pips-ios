/*
# Make create_flash_alert atomic with cleanup

1. Problem
- The app deletes old alerts client-side, then creates a new one via RPC.
- Between the delete and the create, realtime events fire and the UI shows
  a brief "second alert" flash before settling.
- The delete-then-create is not atomic, causing race conditions.

2. Changes
- Update `create_flash_alert` to also clean up the caller's previous alerts
  and their responses/matches inside the same function, making it atomic.
- The app no longer needs to do client-side cleanup before calling the RPC.

3. Security
- Same SECURITY DEFINER + 30-minute cooldown as before.
- Cleanup only affects rows owned by the caller (creator_id = auth.uid()).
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
  v_last_created timestamptz;
  v_old_ids uuid[];
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Check cooldown: no more than one alert per 30 minutes per user
  SELECT created_at INTO v_last_created
  FROM flash_alerts
  WHERE creator_id = v_caller_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_created IS NOT NULL AND now() - v_last_created < interval '30 minutes' THEN
    RAISE EXCEPTION 'Cooldown: vous devez attendre 30 minutes entre chaque alerte flash';
  END IF;

  -- Clean up caller's previous alerts atomically
  SELECT array_agg(id) INTO v_old_ids FROM flash_alerts WHERE creator_id = v_caller_id;
  IF v_old_ids IS NOT NULL THEN
    DELETE FROM flash_responses WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM matches WHERE flash_alert_id = ANY(v_old_ids) AND status = 'pending';
    DELETE FROM flash_alerts WHERE id = ANY(v_old_ids);
  END IF;

  -- Create the new alert
  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

-- Re-grant in case the CREATE OR REPLACE dropped grants
GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
