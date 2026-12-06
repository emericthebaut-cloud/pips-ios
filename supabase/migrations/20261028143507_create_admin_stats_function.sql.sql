/*
# Create admin stats function

1. New Functions
- `get_admin_stats()` — SECURITY DEFINER function that returns aggregate statistics:
  - total_users: count of all profiles
  - users_by_skill: JSON object mapping each skill level to its user count
  - flash_alerts_today: count of flash_alerts created today (UTC)
  - flash_alerts_total: count of all flash_alerts
  - matches_from_flash: count of matches that have a non-null flash_alert_id
  - flash_conversion_rate: ratio of flash_alerts that resulted in at least one match (percentage 0-100)
- Only callable by the admin user (emericthebaut@gmail.com), enforced via auth.jwt() email check.
2. Security
- SECURITY DEFINER so it can read profiles, flash_alerts, and matches regardless of RLS.
- REVOKE EXECUTE from PUBLIC and anon; GRANT EXECUTE to authenticated only.
- Returns a single JSON row with all stats.
*/

CREATE OR REPLACE FUNCTION public.get_admin_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_email text;
  total_users int;
  skill_counts json;
  flash_today int;
  flash_total int;
  matches_from_flash int;
  flash_with_match int;
  conversion_rate numeric;
BEGIN
  -- Verify caller is the admin
  admin_email := auth.jwt() ->> 'email';
  IF admin_email IS NULL THEN
    admin_email := (
      SELECT email FROM auth.users WHERE id = auth.uid()
    );
  END IF;

  IF admin_email <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  -- Total registered users
  SELECT count(*) INTO total_users FROM profiles;

  -- Users by skill level
  SELECT COALESCE(json_object_agg(skill, cnt), '{}'::json) INTO skill_counts
  FROM (
    SELECT skill, count(*) AS cnt
    FROM profiles
    GROUP BY skill
  ) s;

  -- Flash alerts sent today (UTC)
  SELECT count(*) INTO flash_today
  FROM flash_alerts
  WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC');

  -- Total flash alerts
  SELECT count(*) INTO flash_total FROM flash_alerts;

  -- Matches that came from a flash alert
  SELECT count(*) INTO matches_from_flash
  FROM matches
  WHERE flash_alert_id IS NOT NULL;

  -- Flash alerts that resulted in at least one match
  SELECT count(DISTINCT m.flash_alert_id) INTO flash_with_match
  FROM matches m
  WHERE m.flash_alert_id IS NOT NULL;

  -- Conversion rate
  IF flash_total > 0 THEN
    conversion_rate := ROUND((flash_with_match::numeric / flash_total) * 100, 1);
  ELSE
    conversion_rate := 0;
  END IF;

  RETURN json_build_object(
    'total_users', total_users,
    'users_by_skill', skill_counts,
    'flash_alerts_today', flash_today,
    'flash_alerts_total', flash_total,
    'matches_from_flash', matches_from_flash,
    'flash_with_match', flash_with_match,
    'flash_conversion_rate', conversion_rate
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;
