-- Fix: create_tournament_bracket was reading players from `matches`
-- (group matches), but the tournament flow stores players in
-- `tournament_participants`. When no group matches exist, the function
-- found 0 players and raised "Au moins 2 joueurs sont nécessaires" —
-- which appeared as "nothing happens" because the error was swallowed
-- by the client's drawError state (which only shows for the organizer).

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

  -- Already has a bracket?
  IF EXISTS (SELECT 1 FROM tournament_matches WHERE flash_alert_id = p_alert_id) THEN
    RETURN;
  END IF;

  -- Gather players: creator + every participant with a user_id
  SELECT array_agg(DISTINCT user_id) INTO v_player_ids
  FROM tournament_participants
  WHERE flash_alert_id = p_alert_id
    AND user_id IS NOT NULL;

  v_player_ids := array_prepend(v_alert.creator_id, v_player_ids);
  v_player_ids := array_remove(v_player_ids, NULL);

  v_count := array_length(v_player_ids, 1);
  IF v_count IS NULL OR v_count < 2 THEN
    RAISE EXCEPTION 'Au moins 2 joueurs sont nécessaires';
  END IF;

  -- Shuffle using random()
  SELECT array_agg(id ORDER BY random()) INTO v_shuffled
  FROM unnest(v_player_ids) AS id;

  -- Round 1: pair sequentially. Odd → last gets a bye.
  v_round1_count := ceil(v_count / 2.0);
  FOR v_i IN 0..v_round1_count - 1 LOOP
    v_p1 := v_shuffled[v_i * 2 + 1];
    v_p2 := v_shuffled[v_i * 2 + 2];  -- NULL if out of range (bye)

    IF v_p2 IS NULL THEN
      -- Bye: player1 auto-advances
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
