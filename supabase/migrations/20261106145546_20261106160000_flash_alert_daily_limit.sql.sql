/*
# Limit flash alerts to 3 per day per user (admin exempt)

1. Purpose
- All players are limited to creating 3 flash alerts per calendar day.
- When the limit is exceeded, the function raises a clear French error message:
  "Désolé, vous avez atteint votre limite quotidienne de 3 alertes. Réessayez demain."
- The admin user (emericthebaut@gmail.com) is exempt from this limit.

2. Changes
- DROP the two existing overloaded versions of `create_flash_alert` (one without
  p_scheduled_at, one with it) so CREATE OR REPLACE is unambiguous.
- Recreate a single `create_flash_alert` with the full parameter list including
  p_scheduled_at, plus the daily count check:
  - Count rows in `flash_alerts` where `creator_id = caller` and `created_at >= current_date`.
  - If count >= 3 AND the caller's email is NOT 'emericthebaut@gmail.com', raise exception.
- The caller's email is fetched from `auth.users` via the SECURITY DEFINER context.
- All existing insert logic is preserved.

3. Security
- The function remains SECURITY DEFINER with search_path = 'public'.
- EXECUTE is granted to authenticated only.
- The daily limit is enforced server-side and cannot be bypassed by the client.
*/

-- Remove both existing overloads so the new definition is unambiguous
DROP FUNCTION IF EXISTS public.create_flash_alert(text, text, text, integer, text, integer, boolean, boolean);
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
  v_caller_email text;
  v_today_count integer;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Fetch the caller's email to check for admin exemption
  SELECT email INTO v_caller_email FROM auth.users WHERE id = v_caller_id;

  -- Count alerts created today by this user
  SELECT count(*) INTO v_today_count
  FROM flash_alerts
  WHERE creator_id = v_caller_id
    AND created_at >= current_date;

  -- Enforce daily limit of 3, unless the user is the admin
  IF v_today_count >= 3 AND COALESCE(v_caller_email, '') <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Désolé, vous avez atteint votre limite quotidienne de 3 alertes. Réessayez demain.';
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km, creator_participates, bye_participates, scheduled_at)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5), COALESCE(p_creator_participates, true), COALESCE(p_bye_participates, false), p_scheduled_at)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
