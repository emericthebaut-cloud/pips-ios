/*
# Create broadcast_flash_alert function

1. Changes
- Create SECURITY DEFINER function `broadcast_flash_alert` that:
  - Inserts a row into `flash_alerts` with the caller's user ID as creator
  - Creates `matches` rows (status='pending') for every other profile, linking them to the new alert
  - Returns the new flash_alert UUID
- This bypasses RLS issues that were preventing client-side inserts from working
- The function validates that the caller is authenticated via auth.uid()

2. Security
- SECURITY DEFINER: runs with the function owner's privileges, bypassing RLS
- Only callable by authenticated users (TO authenticated)
- Uses auth.uid() to set creator_id — callers cannot impersonate another user
*/

CREATE OR REPLACE FUNCTION public.broadcast_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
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
  v_other_profile record;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  FOR v_other_profile IN SELECT id FROM profiles WHERE id <> v_caller_id LOOP
    INSERT INTO matches (user1_id, user2_id, status, flash_alert_id)
    VALUES (v_caller_id, v_other_profile.id, 'pending', v_alert_id)
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.broadcast_flash_alert TO authenticated;
