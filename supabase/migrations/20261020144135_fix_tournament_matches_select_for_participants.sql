-- Fix: allow tournament_participants (email-based invitees) to read
-- the bracket, not just flash_responses. The tournament flow uses
-- tournament_participants, so the old flash_responses check never matched.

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
    SELECT 1 FROM tournament_participants tp
    WHERE tp.flash_alert_id = tournament_matches.flash_alert_id
      AND tp.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM tournament_matches tm
    WHERE tm.id = tournament_matches.id
      AND (tm.player1_id = auth.uid() OR tm.player2_id = auth.uid())
  )
);
