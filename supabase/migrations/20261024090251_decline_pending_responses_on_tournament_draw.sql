/*
# Decline pending responses on tournament bracket draw

## Problem
When the organizer launches the tournament bracket draw, the
`create_tournament_bracket` function only declines flash_responses
with status = 'accepted' for non-qualified players. Players who have
a 'pending' response (invited but haven't answered yet) still see the
alert as active in their feed.

## Fix
Update the final UPDATE in `create_tournament_bracket` to decline
ALL non-qualified responses (both 'accepted' AND 'pending'), not just
'accepted' ones. This ensures every player who is not in the bracket
sees the alert as declined and it disappears from their feed.

## No schema changes, no new tables, no RLS changes.
*/

CREATE OR REPLACE FUNCTION create_tournament_bracket(p_alert_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert flash_alerts%ROWTYPE;
  v_player_ids uuid[];
  v_qualified_ids uuid[];
  v_count int;
  v_round1_count int;
  v_i int;
  v_p1 uuid;
  v_p2 uuid;
  v_shuffled uuid[];
  v_bye uuid := '00000000-0000-0000-0000-000000000000'::uuid;
  v_slot_count int;
  v_creator_lat double precision;
  v_creator_lng double precision;
  v_radius int;
BEGIN
  SELECT * INTO v_alert FROM flash_alerts WHERE id = p_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;
  IF v_alert.creator_id != auth.uid() THEN RAISE EXCEPTION 'Seul le créateur peut lancer le tirage'; END IF;
  IF v_alert.game_type != 'tournoi' THEN RAISE EXCEPTION 'Pas une alerte tournoi'; END IF;

  IF EXISTS (SELECT 1 FROM tournament_matches WHERE flash_alert_id = p_alert_id) THEN
    RETURN;
  END IF;

  -- Compute how many non-creator, non-bye player slots are available
  v_slot_count := v_alert.players_needed;
  IF v_alert.creator_participates THEN
    v_slot_count := v_slot_count - 1;
  END IF;
  IF v_alert.bye_participates THEN
    v_slot_count := v_slot_count - 1;
  END IF;
  IF v_slot_count < 0 THEN
    v_slot_count := 0;
  END IF;

  -- Get creator location and radius for distance filtering
  SELECT latitude, longitude INTO v_creator_lat, v_creator_lng
  FROM profiles WHERE id = v_alert.creator_id;
  v_radius := COALESCE(v_alert.radius_km, 5);

  -- Gather the first N accepted participants (by response time = qualified)
  -- who are also within the broadcast radius of the creator.
  -- If creator or participant location is missing, the participant is kept.
  SELECT array_agg(user_id) INTO v_qualified_ids
  FROM (
    SELECT tp.user_id
    FROM tournament_participants tp
    JOIN flash_responses fr
      ON fr.flash_alert_id = tp.flash_alert_id
      AND fr.responder_id = tp.user_id
      AND fr.status = 'accepted'
    LEFT JOIN profiles pp ON pp.id = tp.user_id
    WHERE tp.flash_alert_id = p_alert_id
      AND tp.user_id IS NOT NULL
      AND (
        v_creator_lat IS NULL
        OR v_creator_lng IS NULL
        OR pp.latitude IS NULL
        OR pp.longitude IS NULL
        OR (
          6371 * 2 * ATAN2(
            SQRT(
              SIN(RADIANS(pp.latitude - v_creator_lat) / 2) ^ 2
              + COS(RADIANS(v_creator_lat)) * COS(RADIANS(pp.latitude))
              * SIN(RADIANS(pp.longitude - v_creator_lng) / 2) ^ 2
            ),
            SQRT(1 - (
              SIN(RADIANS(pp.latitude - v_creator_lat) / 2) ^ 2
              + COS(RADIANS(v_creator_lat)) * COS(RADIANS(pp.latitude))
              * SIN(RADIANS(pp.longitude - v_creator_lng) / 2) ^ 2
            ))
          )
        ) <= v_radius
      )
    ORDER BY fr.created_at ASC
    LIMIT v_slot_count
  ) AS qualified;

  v_player_ids := COALESCE(v_qualified_ids, ARRAY[]::uuid[]);

  IF v_alert.creator_participates THEN
    v_player_ids := array_prepend(v_alert.creator_id, v_player_ids);
  END IF;

  IF v_alert.bye_participates THEN
    v_player_ids := array_append(v_player_ids, v_bye);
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
    ELSIF v_p1 = v_bye AND v_p2 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_bye, v_bye, v_bye);
    ELSIF v_p1 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_bye, v_p2, v_p2);
    ELSIF v_p2 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_p1, v_bye, v_p1);
    ELSE
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id)
      VALUES (p_alert_id, 1, v_i, v_p1, v_p2);
    END IF;
  END LOOP;

  -- Decline ALL responses (accepted AND pending) from players NOT in the bracket
  -- (waiting-list players, out-of-radius players, and players who never answered).
  -- The creator is never declined.
  UPDATE flash_responses
  SET status = 'declined'
  WHERE flash_alert_id = p_alert_id
    AND status IN ('accepted', 'pending')
    AND responder_id != v_alert.creator_id
    AND responder_id <> ALL(COALESCE(v_player_ids, ARRAY[]::uuid[]));
END;
$$;

GRANT EXECUTE ON FUNCTION create_tournament_bracket(uuid) TO authenticated;
