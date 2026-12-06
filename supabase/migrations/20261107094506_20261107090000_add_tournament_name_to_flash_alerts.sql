/*
# Add tournament name to flash_alerts

1. Schema Changes
- `flash_alerts`: new column `tournament_name text` (nullable). Used only
  for game_type = 'tournoi' alerts. Lets the organizer give the tournament
  a custom name (e.g. "Tournoi du Mercredi") which is shown in the flash
  card and the group conversation title instead of the generic
  "Tournoi N joueurs" message.

2. Function Changes
- `create_flash_alert`: new optional parameter `p_tournament_name text DEFAULT null`.
  Inserted into the `tournament_name` column when provided.
  The old overload signatures are dropped first so CREATE OR REPLACE is unambiguous.

3. Security
- No new tables. RLS unchanged.
- `create_flash_alert` remains SECURITY DEFINER, EXECUTE to authenticated.
*/

ALTER TABLE flash_alerts
  ADD COLUMN IF NOT EXISTS tournament_name text;

-- Drop existing overloads so the new definition is unambiguous
DROP FUNCTION IF EXISTS public.create_flash_alert(text, text, text, integer, text, integer, boolean, boolean, timestamptz);

CREATE OR REPLACE FUNCTION public.create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5,
  p_creator_participates boolean DEFAULT true,
  p_bye_participates boolean DEFAULT false,
  p_scheduled_at timestamptz DEFAULT null,
  p_tournament_name text DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
  v_caller_email text;
  v_today_count integer;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = v_caller_id;

  SELECT count(*) INTO v_today_count
  FROM flash_alerts
  WHERE creator_id = v_caller_id
    AND created_at >= current_date;

  IF v_today_count >= 3 AND COALESCE(v_caller_email, '') <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Désolé, vous avez atteint votre limite quotidienne de 3 alertes. Réessayez demain.';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km, creator_participates, bye_participates, scheduled_at, tournament_name)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5), COALESCE(p_creator_participates, true), COALESCE(p_bye_participates, false), p_scheduled_at, p_tournament_name)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
