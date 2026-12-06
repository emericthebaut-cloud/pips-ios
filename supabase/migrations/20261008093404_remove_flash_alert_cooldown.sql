/*
# Remove 30-minute cooldown from flash alert creation

1. Purpose
- Users were forced to wait 30 minutes between flash alerts.
- This restriction is removed so users can broadcast freely.

2. Changes
- Recreate the `create_flash_alert` function without the cooldown check.
- The function still validates authentication and inserts the alert.
- Direct INSERT on flash_alerts remains revoked (clients must use the RPC).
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
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
