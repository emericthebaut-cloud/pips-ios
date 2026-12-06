/*
# Fix admin stats — count flash matches via snapshot, not the deleted FK

1. Modified Functions
- `get_admin_stats()` — `matches_from_flash` and `flash_with_match` now count matches
  where `flash_message IS NOT NULL` instead of `flash_alert_id IS NOT NULL`.
  The foreign key is `ON DELETE SET NULL`, so when a 1v1 flash alert is accepted and
  deleted, `flash_alert_id` becomes NULL on the match — but the `flash_message` snapshot
  column persists. The old query saw zero flash matches because the FK was always nulled.
  Also affects `flash_conversion_rate` which depends on `flash_with_match`.
2. Security
- No changes: same SECURITY DEFINER, same admin email check, same grants.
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
  classic_total int;
  classic_accepted int;
  classic_pending int;
  classic_declined int;
  classic_rate numeric;
  classic_day json;
  classic_week json;
  games_1v1 int;
  games_chouette int;
  games_tournament int;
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

  -- Flash alerts counts from persistent counter
  SELECT flash_alerts_today, flash_alerts_total
  INTO flash_today, flash_total
  FROM admin_counters WHERE id = 1;

  -- Matches that came from a flash alert (use flash_message snapshot, not the FK
  -- which is ON DELETE SET NULL and becomes NULL when the alert is deleted)
  SELECT count(*) INTO matches_from_flash
  FROM matches
  WHERE flash_message IS NOT NULL;

  -- Flash alerts that resulted in at least one match
  SELECT count(*) INTO flash_with_match
  FROM (
    SELECT DISTINCT flash_message
    FROM matches
    WHERE flash_message IS NOT NULL
  ) m;

  -- Conversion rate (flash)
  IF flash_total > 0 THEN
    conversion_rate := ROUND((flash_with_match::numeric / flash_total) * 100, 1);
  ELSE
    conversion_rate := 0;
  END IF;

  -- Classic matches (1v1, no flash snapshot = direct challenges)
  SELECT count(*) INTO classic_total
  FROM matches
  WHERE is_group_match = false AND flash_message IS NULL;

  SELECT count(*) INTO classic_accepted
  FROM matches
  WHERE is_group_match = false AND flash_message IS NULL AND status = 'accepted';

  SELECT count(*) INTO classic_pending
  FROM matches
  WHERE is_group_match = false AND flash_message IS NULL AND status = 'pending';

  SELECT count(*) INTO classic_declined
  FROM matches
  WHERE is_group_match = false AND flash_message IS NULL AND status = 'declined';

  -- Classic conversion rate
  IF classic_total > 0 THEN
    classic_rate := ROUND((classic_accepted::numeric / classic_total) * 100, 1);
  ELSE
    classic_rate := 0;
  END IF;

  -- Classic matches accepted per day (last 14 days)
  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO classic_day
  FROM (
    SELECT
      to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date,
      count(*) AS count
    FROM matches
    WHERE is_group_match = false
      AND flash_message IS NULL
      AND status = 'accepted'
      AND created_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', created_at)
    ORDER BY date_trunc('day', created_at)
  ) d;

  -- Classic matches accepted per ISO week (last 8 weeks)
  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO classic_week
  FROM (
    SELECT
      to_char(date_trunc('week', created_at), 'YYYY-"W"WW') AS week,
      count(*) AS count
    FROM matches
    WHERE is_group_match = false
      AND flash_message IS NULL
      AND status = 'accepted'
      AND created_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', created_at)
    ORDER BY date_trunc('week', created_at)
  ) w;

  -- Games played by type
  SELECT count(*) INTO games_1v1
  FROM matches
  WHERE is_group_match = false AND status = 'accepted';

  SELECT count(*) INTO games_chouette
  FROM group_conversations;

  SELECT count(*) INTO games_tournament
  FROM tournament_matches
  WHERE winner_id IS NOT NULL;

  RETURN json_build_object(
    'total_users', total_users,
    'users_by_skill', skill_counts,
    'flash_alerts_today', flash_today,
    'flash_alerts_total', flash_total,
    'matches_from_flash', matches_from_flash,
    'flash_with_match', flash_with_match,
    'flash_conversion_rate', conversion_rate,
    'classic_matches_total', classic_total,
    'classic_matches_accepted', classic_accepted,
    'classic_matches_pending', classic_pending,
    'classic_matches_declined', classic_declined,
    'classic_conversion_rate', classic_rate,
    'classic_by_day', classic_day,
    'classic_by_week', classic_week,
    'games_1v1', games_1v1,
    'games_chouette', games_chouette,
    'games_tournament', games_tournament
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;
