/*
# Add "Bye" fictive player to tournaments

## Purpose
In tournament mode, the organizer can include a fictive player called "Bye"
who counts as an extra slot in the bracket. Just like the organizer, Bye
can be toggled on/off (participate or not). When Bye is included, it is
shuffled into the bracket draw alongside real players. Bye always loses
its matches (the real opponent auto-advances).

## Approach
- Use a fixed sentinel UUID `00000000-0000-0000-0000-000000000000` to
  represent Bye in `tournament_matches.player1_id` / `player2_id` /
  `winner_id`. This avoids schema changes to those columns (they are
  already nullable uuid FKs to auth.users). We drop the FK constraints
  so the sentinel UUID — which does not exist in auth.users — is allowed.

## Schema Changes
- `flash_alerts`: new column `bye_participates boolean NOT NULL DEFAULT false`.
- `tournament_matches`: drop FK constraints on player1_id, player2_id,
  winner_id (they referenced auth.users with ON DELETE SET NULL). The
  columns remain nullable uuid — the sentinel UUID is now allowed.

## Function Changes
- `create_flash_alert`: new parameter `p_bye_participates boolean DEFAULT false`.
- `create_tournament_bracket`: include the Bye sentinel UUID in the
  player pool when `bye_participates = true`. When pairing, if a real
  player is matched against Bye, the real player auto-advances (winner
  set immediately). If Bye vs Bye occurs (shouldn't normally), one
  advances arbitrarily.
- `set_tournament_match_winner`: when one of the players is the Bye
  sentinel, only the real player can be set as winner. If the organizer
  corrects a result, Bye matches still auto-resolve.

## Security
- No new tables. RLS unchanged on existing tables.
- `create_flash_alert` remains SECURITY DEFINER, EXECUTE to authenticated.
- `create_tournament_bracket` and `set_tournament_match_winner` remain
  SECURITY DEFINER, EXECUTE to authenticated.
*/

-- Sentinel UUID for the Bye player
-- 00000000-0000-0000-0000-000000000000

ALTER TABLE flash_alerts
  ADD COLUMN IF NOT EXISTS bye_participates boolean NOT NULL DEFAULT false;

-- Drop FK constraints on tournament_matches so the sentinel UUID is allowed
ALTER TABLE tournament_matches
  DROP CONSTRAINT IF EXISTS tournament_matches_player1_id_fkey;
ALTER TABLE tournament_matches
  DROP CONSTRAINT IF EXISTS tournament_matches_player2_id_fkey;
ALTER TABLE tournament_matches
  DROP CONSTRAINT IF EXISTS tournament_matches_winner_id_fkey;

-- ── Update create_flash_alert ───────────────────────────────────────────────

DROP FUNCTION IF EXISTS create_flash_alert(
  p_message text, p_venue text, p_game_time text, p_players_needed integer,
  p_game_type text, p_radius_km integer, p_creator_participates boolean
);

CREATE FUNCTION create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5,
  p_creator_participates boolean DEFAULT true,
  p_bye_participates boolean DEFAULT false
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

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km, creator_participates, bye_participates)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5), COALESCE(p_creator_participates, true), COALESCE(p_bye_participates, false))
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;

-- ── Update create_tournament_bracket ────────────────────────────────────────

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
  v_bye uuid := '00000000-0000-0000-0000-000000000000'::uuid;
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

  -- Include Bye if opted in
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
      -- Odd player out gets a bye (auto-advance)
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_p1, NULL, v_p1);
    ELSIF v_p1 = v_bye AND v_p2 = v_bye THEN
      -- Bye vs Bye (shouldn't happen): pick first as winner
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_bye, v_bye, v_bye);
    ELSIF v_p1 = v_bye THEN
      -- Bye loses to real player
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_bye, v_p2, v_p2);
    ELSIF v_p2 = v_bye THEN
      -- Bye loses to real player
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (p_alert_id, 1, v_i, v_p1, v_bye, v_p1);
    ELSE
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id)
      VALUES (p_alert_id, 1, v_i, v_p1, v_p2);
    END IF;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION create_tournament_bracket(uuid) TO authenticated;

-- ── Update set_tournament_match_winner ──────────────────────────────────────
-- When Bye is involved, the real player auto-wins. Also handle the
-- correction flow: if the organizer corrects a Bye match, re-resolve it.

CREATE OR REPLACE FUNCTION set_tournament_match_winner(p_match_id uuid, p_winner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match tournament_matches%ROWTYPE;
  v_alert flash_alerts%ROWTYPE;
  v_round int;
  v_alert_id uuid;
  v_winners uuid[];
  v_count int;
  v_next_round int;
  v_i int;
  v_p1 uuid;
  v_p2 uuid;
  v_is_creator boolean;
  v_bye uuid := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  SELECT * INTO v_match FROM tournament_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match introuvable'; END IF;

  SELECT * INTO v_alert FROM flash_alerts WHERE id = v_match.flash_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;

  v_is_creator := (auth.uid() = v_alert.creator_id);

  -- Caller must be player1, player2 (non-bye), or the creator
  IF auth.uid() != v_match.player1_id
     AND auth.uid() != v_match.player2_id
     AND NOT v_is_creator THEN
    RAISE EXCEPTION 'Vous ne participez pas à ce match';
  END IF;

  -- If Bye is involved, auto-resolve: real player wins
  IF v_match.player1_id = v_bye AND v_match.player2_id = v_bye THEN
    p_winner_id := v_bye; -- shouldn't happen
  ELSIF v_match.player1_id = v_bye THEN
    -- Real player is player2
    IF p_winner_id IS NULL OR p_winner_id = v_bye THEN
      p_winner_id := v_match.player2_id;
    END IF;
  ELSIF v_match.player2_id = v_bye THEN
    -- Real player is player1
    IF p_winner_id IS NULL OR p_winner_id = v_bye THEN
      p_winner_id := v_match.player1_id;
    END IF;
  END IF;

  -- Winner must be one of the two players
  IF p_winner_id != v_match.player1_id AND p_winner_id != v_match.player2_id THEN
    RAISE EXCEPTION 'Le gagnant doit être un des deux joueurs';
  END IF;

  -- Non-creators can only report if no winner is set yet
  IF v_match.winner_id IS NOT NULL AND NOT v_is_creator THEN
    RETURN;
  END IF;

  v_round := v_match.round;
  v_alert_id := v_match.flash_alert_id;

  -- If the organizer is changing an already-decided match, tear down all
  -- subsequent rounds and rebuild from the corrected result.
  IF v_match.winner_id IS NOT NULL AND p_winner_id != v_match.winner_id THEN
    DELETE FROM tournament_matches
      WHERE flash_alert_id = v_alert_id AND round > v_round;
  END IF;

  -- Set / update the winner
  UPDATE tournament_matches SET winner_id = p_winner_id WHERE id = p_match_id;

  -- Are all matches in this round decided?
  IF EXISTS (
    SELECT 1 FROM tournament_matches
    WHERE flash_alert_id = v_alert_id AND round = v_round AND winner_id IS NULL
  ) THEN
    RETURN;
  END IF;

  -- Collect winners in match_index order
  SELECT array_agg(winner_id ORDER BY match_index) INTO v_winners
  FROM tournament_matches
  WHERE flash_alert_id = v_alert_id AND round = v_round;

  v_count := array_length(v_winners, 1);
  IF v_count IS NULL OR v_count <= 1 THEN
    RETURN;  -- Champion crowned
  END IF;

  -- Generate next round
  v_next_round := v_round + 1;
  FOR v_i IN 0..ceil(v_count / 2.0) - 1 LOOP
    v_p1 := v_winners[v_i * 2 + 1];
    v_p2 := v_winners[v_i * 2 + 2];  -- NULL = bye (auto-advance)

    IF v_p2 IS NULL THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (v_alert_id, v_next_round, v_i, v_p1, NULL, v_p1);
    ELSIF v_p1 = v_bye AND v_p2 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (v_alert_id, v_next_round, v_i, v_bye, v_bye, v_bye);
    ELSIF v_p1 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (v_alert_id, v_next_round, v_i, v_bye, v_p2, v_p2);
    ELSIF v_p2 = v_bye THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (v_alert_id, v_next_round, v_i, v_p1, v_bye, v_p1);
    ELSE
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id)
      VALUES (v_alert_id, v_next_round, v_i, v_p1, v_p2);
    END IF;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION set_tournament_match_winner(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_tournament_match_winner(uuid, uuid) TO authenticated;
