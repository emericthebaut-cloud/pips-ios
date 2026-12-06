/*
# Allow tournament winner correction

## Purpose
The organizer (alert creator) may need to correct a winner they entered by
mistake. Currently `set_tournament_match_winner` silently returns if a winner
is already set, making correction impossible. This migration replaces the
function with one that:
  1. Allows the **organizer** to change the winner of any match, even if
     already decided.
  2. When a winner changes, deletes all subsequent rounds that were
     auto-generated from the old winner and regenerates them from the new
     results — so the bracket stays consistent.
  3. Players (non-organizers) can still report a result only if the match
     has no winner yet (unchanged behaviour).

## Modified Functions
- `set_tournament_match_winner(p_match_id, p_winner_id)`:
    - If caller is the alert creator AND the match already has a winner:
      update the winner, then delete all matches in rounds > current round
      and regenerate the next round from the corrected results.
    - If caller is the alert creator AND the match has no winner yet:
      same as before — set winner and auto-generate next round if round
      is complete.
    - If caller is a player (not organizer): only allowed when no winner
      is set yet (original behaviour).
    - The winner must still be one of the two players in the match.

## Security
- No table schema changes. RLS policies on `tournament_matches` unchanged.
- The function remains SECURITY DEFINER, search_path = public.
- EXECUTE granted to authenticated only.
*/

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
BEGIN
  SELECT * INTO v_match FROM tournament_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match introuvable'; END IF;

  SELECT * INTO v_alert FROM flash_alerts WHERE id = v_match.flash_alert_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;

  v_is_creator := (auth.uid() = v_alert.creator_id);

  -- Caller must be player1, player2, or the creator
  IF auth.uid() != v_match.player1_id
     AND auth.uid() != v_match.player2_id
     AND NOT v_is_creator THEN
    RAISE EXCEPTION 'Vous ne participez pas à ce match';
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

REVOKE EXECUTE ON FUNCTION set_tournament_match_winner(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_tournament_match_winner(uuid, uuid) TO authenticated;
