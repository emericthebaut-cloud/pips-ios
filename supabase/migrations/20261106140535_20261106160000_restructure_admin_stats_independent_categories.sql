/*
# Restructure admin stats: three independent category sections (1v1, Chouette, Tournoi)

1. Modified Functions
- `get_admin_stats()` — completely restructured to return three independent stat blocks:
  - `stats_1v1`: total, accepted, pending, declined, conversion rate, by_day, by_week
    (from `matches` where `is_group_match = false`; split into flash-origin vs direct)
  - `stats_chouette`: total groups, active groups (with messages), total participants,
    avg participants per group, by_day, by_week
    (from `group_conversations` + `group_conversation_participants`)
  - `stats_tournament`: total tournaments, tournaments with bracket drawn, total matches played,
    champions crowned, total participants, by_day, by_week
    (from `tournament_participants` + `tournament_matches`)

- Each section has its own trend charts (by day / by week) where applicable.
- Flash alerts section stays as-is (cross-cutting since flash alerts feed all three categories).
- Users section stays as-is.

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
  -- 1v1 stats
  v1_total int;
  v1_accepted int;
  v1_pending int;
  v1_declined int;
  v1_from_flash int;
  v1_rate numeric;
  v1_day json;
  v1_week json;
  -- Chouette stats
  ch_total int;
  ch_active int;
  ch_participants int;
  ch_avg_participants numeric;
  ch_day json;
  ch_week json;
  -- Tournament stats
  tn_total int;
  tn_drawn int;
  tn_matches_played int;
  tn_champions int;
  tn_participants int;
  tn_day json;
  tn_week json;
BEGIN
  -- Verify caller is the admin
  admin_email := auth.jwt() ->> 'email';
  IF admin_email IS NULL THEN
    admin_email := (SELECT email FROM auth.users WHERE id = auth.uid());
  END IF;
  IF admin_email <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  -- Total registered users
  SELECT count(*) INTO total_users FROM profiles;

  -- Users by skill level (NULL grouped as 'Non renseigné')
  SELECT COALESCE(json_object_agg(skill, cnt), '{}'::json) INTO skill_counts
  FROM (
    SELECT COALESCE(skill, 'Non renseigné') AS skill, count(*) AS cnt
    FROM profiles GROUP BY COALESCE(skill, 'Non renseigné')
  ) s;

  -- Flash alerts counts from persistent counter
  SELECT flash_alerts_today, flash_alerts_total INTO flash_today, flash_total
  FROM admin_counters WHERE id = 1;

  -- ========== 1v1 STATS ==========
  SELECT count(*) INTO v1_total
  FROM matches WHERE is_group_match = false;

  SELECT count(*) INTO v1_accepted
  FROM matches WHERE is_group_match = false AND status = 'accepted';

  SELECT count(*) INTO v1_pending
  FROM matches WHERE is_group_match = false AND status = 'pending';

  SELECT count(*) INTO v1_declined
  FROM matches WHERE is_group_match = false AND status = 'declined';

  SELECT count(*) INTO v1_from_flash
  FROM matches WHERE is_group_match = false AND flash_message IS NOT NULL;

  IF v1_total > 0 THEN
    v1_rate := ROUND((v1_accepted::numeric / v1_total) * 100, 1);
  ELSE
    v1_rate := 0;
  END IF;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO v1_day
  FROM (
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date,
           count(*) AS count
    FROM matches WHERE is_group_match = false AND status = 'accepted'
      AND created_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', created_at) ORDER BY date_trunc('day', created_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO v1_week
  FROM (
    SELECT to_char(date_trunc('week', created_at), 'YYYY-"W"WW') AS week,
           count(*) AS count
    FROM matches WHERE is_group_match = false AND status = 'accepted'
      AND created_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', created_at) ORDER BY date_trunc('week', created_at)
  ) w;

  -- ========== CHOUETTE STATS ==========
  SELECT count(*) INTO ch_total FROM group_conversations;

  SELECT count(*) INTO ch_active
  FROM group_conversations gc
  WHERE EXISTS (SELECT 1 FROM messages m WHERE m.group_conversation_id = gc.id);

  SELECT count(*) INTO ch_participants
  FROM group_conversation_participants
  WHERE left_at IS NULL;

  IF ch_total > 0 THEN
    ch_avg_participants := ROUND((ch_participants::numeric / ch_total), 1);
  ELSE
    ch_avg_participants := 0;
  END IF;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO ch_day
  FROM (
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date,
           count(*) AS count
    FROM group_conversations WHERE created_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', created_at) ORDER BY date_trunc('day', created_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO ch_week
  FROM (
    SELECT to_char(date_trunc('week', created_at), 'YYYY-"W"WW') AS week,
           count(*) AS count
    FROM group_conversations WHERE created_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', created_at) ORDER BY date_trunc('week', created_at)
  ) w;

  -- ========== TOURNAMENT STATS ==========
  SELECT count(DISTINCT flash_alert_id) INTO tn_total
  FROM tournament_participants WHERE flash_alert_id IS NOT NULL;

  SELECT count(DISTINCT flash_alert_id) INTO tn_drawn
  FROM tournament_matches WHERE flash_alert_id IS NOT NULL;

  SELECT count(*) INTO tn_matches_played
  FROM tournament_matches WHERE winner_id IS NOT NULL;

  SELECT count(DISTINCT winner_id) INTO tn_champions
  FROM tournament_matches
  WHERE winner_id IS NOT NULL
    AND flash_alert_id IN (
      SELECT flash_alert_id FROM tournament_matches tm2
      WHERE tm2.round = (
        SELECT max(round) FROM tournament_matches tm3
        WHERE tm3.flash_alert_id = tournament_matches.flash_alert_id
      )
    );

  SELECT count(*) INTO tn_participants FROM tournament_participants;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO tn_day
  FROM (
    SELECT to_char(date_trunc('day', added_at), 'YYYY-MM-DD') AS date,
           count(DISTINCT flash_alert_id) AS count
    FROM tournament_participants
    WHERE flash_alert_id IS NOT NULL AND added_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', added_at) ORDER BY date_trunc('day', added_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO tn_week
  FROM (
    SELECT to_char(date_trunc('week', added_at), 'YYYY-"W"WW') AS week,
           count(DISTINCT flash_alert_id) AS count
    FROM tournament_participants
    WHERE flash_alert_id IS NOT NULL AND added_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', added_at) ORDER BY date_trunc('week', added_at)
  ) w;

  RETURN json_build_object(
    'total_users', total_users,
    'users_by_skill', skill_counts,
    'flash_alerts_today', flash_today,
    'flash_alerts_total', flash_total,
    'stats_1v1', json_build_object(
      'total', v1_total,
      'accepted', v1_accepted,
      'pending', v1_pending,
      'declined', v1_declined,
      'from_flash', v1_from_flash,
      'conversion_rate', v1_rate,
      'by_day', v1_day,
      'by_week', v1_week
    ),
    'stats_chouette', json_build_object(
      'total', ch_total,
      'active', ch_active,
      'participants', ch_participants,
      'avg_participants', ch_avg_participants,
      'by_day', ch_day,
      'by_week', ch_week
    ),
    'stats_tournament', json_build_object(
      'total', tn_total,
      'drawn', tn_drawn,
      'matches_played', tn_matches_played,
      'champions', tn_champions,
      'participants', tn_participants,
      'by_day', tn_day,
      'by_week', tn_week
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;
