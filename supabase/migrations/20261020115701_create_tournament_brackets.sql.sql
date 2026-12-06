/*
# Create tournament bracket system

## Purpose
In "tournoi" game type, after the creator forms the group of players,
they can launch a random draw that generates a single-elimination bracket.
Players report their match results (win/lose) round by round until a champion
is crowned.

## New Tables
- `tournament_matches`: stores each match in the bracket
  - id (uuid PK)
  - flash_alert_id (FK to flash_alerts)
  - round (int, 1-based: 1 = first round, increases toward the final)
  - match_index (int, position within the round, 0-based)
  - player1_id (uuid, FK auth.users, nullable for future rounds not yet generated)
  - player2_id (uuid, FK auth.users, nullable = bye/auto-advance)
  - winner_id (uuid, FK auth.users, nullable until result reported)
  - created_at (timestamptz)

## New Functions (SECURITY DEFINER)
- `create_tournament_bracket(p_alert_id)`:
    Called by the alert creator after the group is formed.
    Reads the selected players from group matches (is_group_match = true)
    plus the creator. Shuffles randomly. Pairs sequentially into round 1.
    Odd player count → last player gets a bye (player2 null, winner = player1).
    Idempotent: if a bracket already exists for the alert, returns early.
- `set_tournament_match_winner(p_match_id, p_winner_id)`:
    Called by a match participant or the alert creator to report a result.
    Sets winner_id. When all matches in the round have a winner, auto-generates
    the next round (pairing winners, byes for odd counts) until one winner
    remains (the champion).

## Security
- RLS enabled on tournament_matches.
- SELECT: the alert creator or any player with an accepted flash_response.
- UPDATE: only via the SECURITY DEFINER RPC (direct update allowed for
  player1, player2, or alert creator as a fallback).
- INSERT/DELETE: creator only (the RPCs handle normal inserts).
*/

CREATE TABLE IF NOT EXISTS tournament_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flash_alert_id uuid NOT NULL REFERENCES flash_alerts(id) ON DELETE CASCADE,
  round int NOT NULL DEFAULT 1,
  match_index int NOT NULL DEFAULT 0,
  player1_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  player2_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  winner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE tournament_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_tournament_matches" ON tournament_matches;
CREATE POLICY "select_tournament_matches"
ON tournament_matches FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_matches.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM flash_responses fr
    WHERE fr.flash_alert_id = tournament_matches.flash_alert_id
      AND fr.responder_id = auth.uid()
      AND fr.status = 'accepted'
  )
);

DROP POLICY IF EXISTS "update_tournament_matches" ON tournament_matches;
CREATE POLICY "update_tournament_matches"
ON tournament_matches FOR UPDATE
TO authenticated
USING (
  player1_id = auth.uid()
  OR player2_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_matches.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
)
WITH CHECK (true);

DROP POLICY IF EXISTS "insert_tournament_matches" ON tournament_matches;
CREATE POLICY "insert_tournament_matches"
ON tournament_matches FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_matches.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "delete_tournament_matches" ON tournament_matches;
CREATE POLICY "delete_tournament_matches"
ON tournament_matches FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_matches.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
);

-- Add tournament_matches to the realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'tournament_matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE tournament_matches;
  END IF;
END $$;


-- ── create_tournament_bracket ──────────────────────────────────────────────
-- Shuffles the selected players + creator and generates round-1 matches.
-- Idempotent: does nothing if a bracket already exists for the alert.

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

  -- Gather selected players: creator + every user2_id from group matches
  SELECT array_agg(DISTINCT user2_id) INTO v_player_ids
  FROM matches
  WHERE flash_alert_id = p_alert_id AND is_group_match = true;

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


-- ── set_tournament_match_winner ────────────────────────────────────────────
-- Reports a match result and auto-generates the next round when all matches
-- in the current round are decided.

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
BEGIN
  SELECT * INTO v_match FROM tournament_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match introuvable'; END IF;

  SELECT * INTO v_alert FROM flash_alerts WHERE id = v_match.flash_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;

  -- Caller must be player1, player2, or the creator
  IF auth.uid() != v_match.player1_id
     AND auth.uid() != v_match.player2_id
     AND auth.uid() != v_alert.creator_id THEN
    RAISE EXCEPTION 'Vous ne participez pas à ce match';
  END IF;

  -- Winner must be one of the two players
  IF p_winner_id != v_match.player1_id AND p_winner_id != v_match.player2_id THEN
    RAISE EXCEPTION 'Le gagnant doit être un des deux joueurs';
  END IF;

  -- Already decided?
  IF v_match.winner_id IS NOT NULL THEN
    RETURN;
  END IF;

  UPDATE tournament_matches SET winner_id = p_winner_id WHERE id = p_match_id;

  v_round := v_match.round;
  v_alert_id := v_match.flash_alert_id;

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
    v_p2 := v_winners[v_i * 2 + 2];  -- NULL = bye

    IF v_p2 IS NULL THEN
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id, winner_id)
      VALUES (v_alert_id, v_next_round, v_i, v_p1, NULL, v_p1);
    ELSE
      INSERT INTO tournament_matches (flash_alert_id, round, match_index, player1_id, player2_id)
      VALUES (v_alert_id, v_next_round, v_i, v_p1, v_p2);
    END IF;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION set_tournament_match_winner(uuid, uuid) TO authenticated;