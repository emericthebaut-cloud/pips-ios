/*
# Add rate limiting to flash_alerts inserts

1. Problem
- A user (Jean paptiste / jbt@gmail.com) is repeatedly creating flash alerts
  every ~5 minutes, flooding the app with automatic-looking alerts.
- The client-side INSERT permission on flash_alerts allows unlimited inserts.

2. Changes
- Revoke INSERT privilege from anon and authenticated roles on flash_alerts
  so direct client inserts via the Supabase REST API no longer work.
- Create a SECURITY DEFINER function `create_flash_alert` that:
  - Validates the caller is authenticated
  - Enforces a 30-minute cooldown: if the caller created an alert within the
    last 30 minutes, it raises an exception and the insert is blocked
  - Inserts the new alert row
  - Returns the new alert UUID
- Grant EXECUTE on the function to authenticated only

3. Security
- The function is SECURITY DEFINER with search_path = public
- Only authenticated users can call it
- Rate limiting prevents alert spam
- The app frontend must use supabase.rpc('create_flash_alert', {...}) instead
  of direct .from('flash_alerts').insert(...)
*/

-- Revoke direct INSERT from client roles
REVOKE INSERT ON flash_alerts FROM anon, authenticated;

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

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
