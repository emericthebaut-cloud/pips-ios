/*
# Let tournament invitees read their own participant row

## Problem
RLS on tournament_participants only allowed the alert creator to SELECT rows.
When a recipient opened "Trouver une partie", the query returned an empty list,
so `tournamentParticipants` was undefined and the alert was hidden — the invitee
saw nothing even though they received a notification.

## Fix
- Replace the SELECT policy with one that allows:
  1. The alert creator (organizer) to read all rows for their tournament.
  2. An invited user to read their own row (where user_id = auth.uid()).
- Insert and Delete policies stay creator-only (unchanged).
*/

ALTER TABLE tournament_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_tournament_participants" ON tournament_participants;
CREATE POLICY "select_tournament_participants"
ON tournament_participants FOR SELECT
TO authenticated
USING (
  -- organizer can see all participants of their tournament
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_participants.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
  -- invitee can see their own row
  OR tournament_participants.user_id = auth.uid()
);