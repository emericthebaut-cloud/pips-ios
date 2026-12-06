/*
# Fix matches INSERT policy to allow both participants

## Problem
The existing INSERT policy on `matches` only allowed `user1_id` to insert
(auth.uid() = user1_id). But when a responder accepts a flash alert from
the Flash Table, the responder (who will be user2_id) needs to create the
pending match. This insert was silently failing because auth.uid() != user1_id.

## Changes
- Drop the old `matches_insert_own` policy.
- Create new `matches_insert_participants` policy allowing any authenticated
  user to insert a match as long as they are one of the two participants
  (auth.uid() = user1_id OR auth.uid() = user2_id).
*/

DROP POLICY IF EXISTS "matches_insert_own" ON matches;
DROP POLICY IF EXISTS "matches_insert_participants" ON matches;

CREATE POLICY "matches_insert_participants"
ON matches FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user1_id OR auth.uid() = user2_id);