/*
# Add scheduled_at to flash_alerts

1. Changes
- Add `scheduled_at` (timestamptz, nullable) column to `flash_alerts`.
  Stores the exact date/time the game is scheduled for, so the app can
  auto-expire 1v1 alerts that reach this time without a match.
- Update `create_flash_alert` function to accept a new `p_scheduled_at`
  parameter (timestamptz, nullable) and persist it.

2. Security
- No new tables. No policy changes. Existing RLS on flash_alerts is unchanged.
- The function remains SECURITY DEFINER with search_path = 'public'.
*/

ALTER TABLE flash_alerts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

CREATE OR REPLACE FUNCTION public.create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5,
  p_creator_participates boolean DEFAULT true,
  p_bye_participates boolean DEFAULT false,
  p_scheduled_at timestamptz DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km, creator_participates, bye_participates, scheduled_at)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5), COALESCE(p_creator_participates, true), COALESCE(p_bye_participates, false), p_scheduled_at)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$function$;
