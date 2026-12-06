/*
# Fix matches UPDATE policy to allow both participants

## Problem
The existing UPDATE policy on `matches` only allowed `user2_id` to update
the row. But the creator (`user1_id`) also needs to update the match status
— specifically when selecting a responder from the Flash Table (setting
status from 'pending' to 'accepted'). This caused the creator's selection
to silently fail due to RLS.

## Changes
- Drop the old `matches_update_own` policy that restricted UPDATE to user2 only.
- Create new `matches_update_participants` policy allowing both user1 and user2
  to update the match, with WITH CHECK ensuring the updater is still a participant.
*/

DROP POLICY IF EXISTS "matches_update_own" ON matches;
DROP POLICY IF EXISTS "matches_update_participants" ON matches;

CREATE POLICY "matches_update_participants"
ON matches FOR UPDATE
TO authenticated
USING (auth.uid() = user1_id OR auth.uid() = user2_id)
WITH CHECK (auth.uid() = user1_id OR auth.uid() = user2_id);