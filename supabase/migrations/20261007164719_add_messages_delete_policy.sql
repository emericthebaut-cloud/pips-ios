/*
# Add DELETE policy on messages table

## Summary
Allows authenticated users to delete messages from matches they are a participant in (either as user1 or user2).
This is needed so users can delete conversations (messages are deleted before the match row).

## Security
- Adds a DELETE policy on `messages` scoped to authenticated users who are participants in the match.
- No other changes.
*/

DROP POLICY IF EXISTS "messages_delete_own" ON messages;

CREATE POLICY "messages_delete_own"
ON messages FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.id = messages.match_id
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
);
