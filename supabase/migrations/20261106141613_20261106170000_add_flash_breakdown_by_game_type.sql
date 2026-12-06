/*
# Add per-game-type flash alert counters for admin stats

1. Schema Changes
- `admin_counters`: add three columns to track cumulative flash alerts by game type:
  - `flash_1v1_total` (int, default 0)
  - `flash_chouette_total` (int, default 0)
  - `flash_tournoi_total` (int, default 0)

2. Modified Functions
- `increment_flash_alert_counter()` — also increments the per-type counter based on NEW.game_type
- `get_admin_stats()` — returns `flash_breakdown` object with counts + percentages per game type

3. Backfill
- Estimate historical per-type counts from surviving data:
  - 1v1: matches with flash_message IS NOT NULL and is_group_match = false
  - chouette: group_conversations (all, since they're all from flash alerts)
  - tournoi: distinct flash_alert_id in tournament_participants (may be 0 if alerts deleted)
  - Plus any current flash_alerts rows
- Use GREATEST so we never decrease the counters.

4. Security
- No changes: same SECURITY DEFINER, same admin email check, same grants.
*/

ALTER TABLE admin_counters
  ADD COLUMN IF NOT EXISTS flash_1v1_total int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS flash_chouette_total int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS flash_tournoi_total int NOT NULL DEFAULT 0;

-- Backfill from surviving historical data
DO $$
DECLARE
  v_1v1 int;
  v_chouette int;
  v_tournoi int;
  v_current_1v1 int;
  v_current_chouette int;
  v_current_tournoi int;
BEGIN
  -- Historical: 1v1 matches from flash (use flash_message since flash_alert_id is SET NULL)
  SELECT count(DISTINCT flash_message) INTO v_1v1
  FROM matches WHERE flash_message IS NOT NULL AND is_group_match = false;

  -- Historical: chouette groups (all group_conversations come from flash alerts)
  SELECT count(*) INTO v_chouette FROM group_conversations;

  -- Historical: tournoi (distinct flash_alert_id in tournament_participants)
  SELECT count(DISTINCT flash_alert_id) INTO v_tournoi
  FROM tournament_participants WHERE flash_alert_id IS NOT NULL;

  -- Current surviving flash_alerts by type
  SELECT count(*) INTO v_current_1v1 FROM flash_alerts WHERE game_type = '1v1';
  SELECT count(*) INTO v_current_chouette FROM flash_alerts WHERE game_type = 'chouette';
  SELECT count(*) INTO v_current_tournoi FROM flash_alerts WHERE game_type = 'tournoi';

  UPDATE admin_counters
  SET
    flash_1v1_total = GREATEST(flash_1v1_total, v_1v1 + v_current_1v1),
    flash_chouette_total = GREATEST(flash_chouette_total, v_chouette + v_current_chouette),
    flash_tournoi_total = GREATEST(flash_tournoi_total, v_tournoi + v_current_tournoi)
  WHERE id = 1;
END $$;

-- Updated trigger to also increment per-type counters
CREATE OR REPLACE FUNCTION public.increment_flash_alert_counter()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today_date date := CURRENT_DATE;
  stored_date date;
BEGIN
  SELECT flash_alerts_today_date INTO stored_date FROM admin_counters WHERE id = 1 FOR UPDATE;

  IF stored_date IS NULL OR stored_date <> today_date THEN
    UPDATE admin_counters
    SET
      flash_alerts_today = 1,
      flash_alerts_today_date = today_date,
      flash_alerts_total = flash_alerts_total + 1,
      flash_1v1_total = flash_1v1_total + CASE WHEN NEW.game_type = '1v1' THEN 1 ELSE 0 END,
      flash_chouette_total = flash_chouette_total + CASE WHEN NEW.game_type = 'chouette' THEN 1 ELSE 0 END,
      flash_tournoi_total = flash_tournoi_total + CASE WHEN NEW.game_type = 'tournoi' THEN 1 ELSE 0 END
    WHERE id = 1;
  ELSE
    UPDATE admin_counters
    SET
      flash_alerts_today = flash_alerts_today + 1,
      flash_alerts_total = flash_alerts_total + 1,
      flash_1v1_total = flash_1v1_total + CASE WHEN NEW.game_type = '1v1' THEN 1 ELSE 0 END,
      flash_chouette_total = flash_chouette_total + CASE WHEN NEW.game_type = 'chouette' THEN 1 ELSE 0 END,
      flash_tournoi_total = flash_tournoi_total + CASE WHEN NEW.game_type = 'tournoi' THEN 1 ELSE 0 END
    WHERE id = 1;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_flash_alert_counter() FROM PUBLIC, anon;

-- Updated get_admin_stats with flash_breakdown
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
  flash_1v1 int;
  flash_chouette int;
  flash_tournoi int;
  flash_pct_1v1 numeric;
  flash_pct_chouette numeric;
  flash_pct_tournoi numeric;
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
  admin_email := auth.jwt() ->> 'email';
  IF admin_email IS NULL THEN
    admin_email := (SELECT email FROM auth.users WHERE id = auth.uid());
  END IF;
  IF admin_email <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  SELECT count(*) INTO total_users FROM profiles;

  SELECT COALESCE(json_object_agg(skill, cnt), '{}'::json) INTO skill_counts
  FROM (
    SELECT COALESCE(skill, 'Non renseigné') AS skill, count(*) AS cnt
    FROM profiles GROUP BY COALESCE(skill, 'Non renseigné')
  ) s;

  -- Flash alert counts (total + per type) from persistent counter
  SELECT flash_alerts_today, flash_alerts_total,
         flash_1v1_total, flash_chouette_total, flash_tournoi_total
  INTO flash_today, flash_total, flash_1v1, flash_chouette, flash_tournoi
  FROM admin_counters WHERE id = 1;

  -- Percentages
  IF flash_total > 0 THEN
    flash_pct_1v1 := ROUND((flash_1v1::numeric / flash_total) * 100, 1);
    flash_pct_chouette := ROUND((flash_chouette::numeric / flash_total) * 100, 1);
    flash_pct_tournoi := ROUND((flash_tournoi::numeric / flash_total) * 100, 1);
  ELSE
    flash_pct_1v1 := 0;
    flash_pct_chouette := 0;
    flash_pct_tournoi := 0;
  END IF;

  -- ========== 1v1 STATS ==========
  SELECT count(*) INTO v1_total FROM matches WHERE is_group_match = false;
  SELECT count(*) INTO v1_accepted FROM matches WHERE is_group_match = false AND status = 'accepted';
  SELECT count(*) INTO v1_pending FROM matches WHERE is_group_match = false AND status = 'pending';
  SELECT count(*) INTO v1_declined FROM matches WHERE is_group_match = false AND status = 'declined';
  SELECT count(*) INTO v1_from_flash FROM matches WHERE is_group_match = false AND flash_message IS NOT NULL;

  IF v1_total > 0 THEN
    v1_rate := ROUND((v1_accepted::numeric / v1_total) * 100, 1);
  ELSE
    v1_rate := 0;
  END IF;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO v1_day
  FROM (
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date, count(*) AS count
    FROM matches WHERE is_group_match = false AND status = 'accepted'
      AND created_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', created_at) ORDER BY date_trunc('day', created_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO v1_week
  FROM (
    SELECT to_char(date_trunc('week', created_at), 'YYYY-"W"WW') AS week, count(*) AS count
    FROM matches WHERE is_group_match = false AND status = 'accepted'
      AND created_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', created_at) ORDER BY date_trunc('week', created_at)
  ) w;

  -- ========== CHOUETTE STATS ==========
  SELECT count(*) INTO ch_total FROM group_conversations;
  SELECT count(*) INTO ch_active FROM group_conversations gc
  WHERE EXISTS (SELECT 1 FROM messages m WHERE m.group_conversation_id = gc.id);
  SELECT count(*) INTO ch_participants FROM group_conversation_participants WHERE left_at IS NULL;
  IF ch_total > 0 THEN
    ch_avg_participants := ROUND((ch_participants::numeric / ch_total), 1);
  ELSE
    ch_avg_participants := 0;
  END IF;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO ch_day
  FROM (
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date, count(*) AS count
    FROM group_conversations WHERE created_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', created_at) ORDER BY date_trunc('day', created_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO ch_week
  FROM (
    SELECT to_char(date_trunc('week', created_at), 'YYYY-"W"WW') AS week, count(*) AS count
    FROM group_conversations WHERE created_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', created_at) ORDER BY date_trunc('week', created_at)
  ) w;

  -- ========== TOURNAMENT STATS ==========
  SELECT count(DISTINCT flash_alert_id) INTO tn_total FROM tournament_participants WHERE flash_alert_id IS NOT NULL;
  SELECT count(DISTINCT flash_alert_id) INTO tn_drawn FROM tournament_matches WHERE flash_alert_id IS NOT NULL;
  SELECT count(*) INTO tn_matches_played FROM tournament_matches WHERE winner_id IS NOT NULL;
  SELECT count(DISTINCT winner_id) INTO tn_champions FROM tournament_matches WHERE winner_id IS NOT NULL
    AND flash_alert_id IN (
      SELECT flash_alert_id FROM tournament_matches tm2
      WHERE tm2.round = (SELECT max(round) FROM tournament_matches tm3 WHERE tm3.flash_alert_id = tournament_matches.flash_alert_id)
    );
  SELECT count(*) INTO tn_participants FROM tournament_participants;

  SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) INTO tn_day
  FROM (
    SELECT to_char(date_trunc('day', added_at), 'YYYY-MM-DD') AS date, count(DISTINCT flash_alert_id) AS count
    FROM tournament_participants WHERE flash_alert_id IS NOT NULL AND added_at >= now() - interval '14 days'
    GROUP BY date_trunc('day', added_at) ORDER BY date_trunc('day', added_at)
  ) d;

  SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json) INTO tn_week
  FROM (
    SELECT to_char(date_trunc('week', added_at), 'YYYY-"W"WW') AS week, count(DISTINCT flash_alert_id) AS count
    FROM tournament_participants WHERE flash_alert_id IS NOT NULL AND added_at >= now() - interval '56 days'
    GROUP BY date_trunc('week', added_at) ORDER BY date_trunc('week', added_at)
  ) w;

  RETURN json_build_object(
    'total_users', total_users,
    'users_by_skill', skill_counts,
    'flash_alerts_today', flash_today,
    'flash_alerts_total', flash_total,
    'flash_breakdown', json_build_object(
      '1v1', flash_1v1,
      'chouette', flash_chouette,
      'tournoi', flash_tournoi,
      'pct_1v1', flash_pct_1v1,
      'pct_chouette', flash_pct_chouette,
      'pct_tournoi', flash_pct_tournoi
    ),
    'stats_1v1', json_build_object(
      'total', v1_total, 'accepted', v1_accepted, 'pending', v1_pending,
      'declined', v1_declined, 'from_flash', v1_from_flash, 'conversion_rate', v1_rate,
      'by_day', v1_day, 'by_week', v1_week
    ),
    'stats_chouette', json_build_object(
      'total', ch_total, 'active', ch_active, 'participants', ch_participants,
      'avg_participants', ch_avg_participants, 'by_day', ch_day, 'by_week', ch_week
    ),
    'stats_tournament', json_build_object(
      'total', tn_total, 'drawn', tn_drawn, 'matches_played', tn_matches_played,
      'champions', tn_champions, 'participants', tn_participants,
      'by_day', tn_day, 'by_week', tn_week
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;
