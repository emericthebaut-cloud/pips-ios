-- Let tournament organizer opt out of playing.
-- New column creator_participates (bool, default true for backward compat).
-- create_flash_alert gains a p_creator_participates parameter.
-- create_tournament_bracket only includes the creator when the flag is true.

ALTER TABLE flash_alerts
  ADD COLUMN IF NOT EXISTS creator_participates boolean NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS create_flash_alert(
  p_message text, p_venue text, p_game_time text, p_players_needed integer, p_game_type text, p_radius_km integer
);

CREATE FUNCTION create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5,
  p_creator_participates boolean DEFAULT true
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

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km, creator_participates)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5), COALESCE(p_creator_participates, true))
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;

-- Update create_tournament_bracket to respect creator_participates
CREATE OR REPLACE FUNCTION create_tournament_bracket(p_alert_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert flash_alerts%ROWTYPE;
  v_player_ids uuid[];
  v_count int;
  v_round1_count int;
  v_i int;
  v_p1 uuid;
  v_p2 uuid;
  v_shuffled uuid[];
BEGIN
  SELECT * INTO v_alert FROM flash_alerts WHERE id = p_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;
  IF v_alert.creator_id != auth.uid() THEN RAISE EXCEPTION 'Seul le créateur peut lancer le tirage'; END IF;
  IF v_alert.game_type != 'tournoi' THEN RAISE EXCEPTION 'Pas une alerte tournoi'; END IF;

  IF EXISTS (SELECT 1 FROM tournament_matches WHERE flash_alert_id = p_alert_id) THEN
    RETURN;
  END IF;

  -- Gather invited players with a known user_id from tournament_participants
  SELECT array_agg(DISTINCT user_id) INTO v_player_ids
  FROM tournament_participants
  WHERE flash_alert_id = p_alert_id AND user_id IS NOT NULL;

  -- Include creator only if they opted to participate
  IF v_alert.creator_participates THEN
    v_player_ids := array_prepend(v_alert.creator_id, v_player_ids);
  END IF;

  v_player_ids := array_remove(v_player_ids, NULL);

  v_count := array_length(v_player_ids, 1);
  IF v_count IS NULL OR v_count < 2 THEN
    RAISE EXCEPTION 'Au moins 2 joueurs sont nécessaires';
  END IF;

  SELECT array_agg(id ORDER BY random()) INTO v_shuffled
  FROM unnest(v_player_ids) AS id;

  v_round1_count := ceil(v_count / 2.0);
  FOR v_i IN 0..v_round1_count - 1 LOOP
    v_p1 := v_shuffled[v_i * 2 + 1];
    v_p2 := v_shuffled[v_i * 2 + 2];

    IF v_p2 IS NULL THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_p1, NULL, v_p1);
    ELSE
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id)
      VALUES (p_alert_id, 1, v_i, v_p1, v_p2);
    END IF;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION create_tournament_bracket(uuid) TO authenticated;
