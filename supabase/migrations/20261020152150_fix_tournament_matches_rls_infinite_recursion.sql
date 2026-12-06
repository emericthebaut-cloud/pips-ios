-- Fix: infinite recursion in select_tournament_matches policy.
-- The old policy had a self-referencing subquery on tournament_matches
-- (checking player1_id/player2_id), which caused PostgreSQL to error
-- with "infinite recursion detected in policy" — so every SELECT on
-- the table failed silently for all users, and the bracket never loaded.

DROP POLICY IF EXISTS "select_tournament_matches" ON tournament_matches;
CREATE POLICY "select_tournament_matches"
ON tournament_matches FOR SELECT
TO authenticated
USING (
  -- Organizer (alert creator) can see all matches for their tournament
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_matches.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
  -- Invited participant can see matches for their tournament
  OR EXISTS (
    SELECT 1 FROM tournament_participants tp
    WHERE tp.flash_alert_id = tournament_matches.flash_alert_id
      AND tp.user_id = auth.uid()
  )
  -- Player assigned to a match (use columns directly, NOT a subquery on the same table)
  OR tournament_matches.player1_id = auth.uid()
  OR tournament_matches.player2_id = auth.uid()
);
