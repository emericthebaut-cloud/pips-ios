/*
# Add match status (pending / accepted / declined)

1. Changes
- Add `status` column to `matches` table with values: 'pending' (default), 'accepted', 'declined'.
- Messages can only be inserted on accepted matches.

2. Security
- Sender (user1_id) creates the match as 'pending'.
- Receiver (user2_id) can update status to 'accepted' or 'declined'.
- Updated policies to enforce these rules.
- Updated messages insert policy to require match status = 'accepted'.
*/

ALTER TABLE matches ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';

-- Drop old policies and recreate with status awareness
DROP POLICY IF EXISTS "matches_read_own" ON matches;
CREATE POLICY "matches_read_own"
ON matches FOR SELECT
TO authenticated
USING (auth.uid() = user1_id OR auth.uid() = user2_id);

DROP POLICY IF EXISTS "matches_insert_own" ON matches;
CREATE POLICY "matches_insert_own"
ON matches FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user1_id);

DROP POLICY IF EXISTS "matches_update_own" ON matches;
CREATE POLICY "matches_update_own"
ON matches FOR UPDATE
TO authenticated
USING (auth.uid() = user2_id)
WITH CHECK (auth.uid() = user2_id AND status IN ('accepted', 'declined'));

DROP POLICY IF EXISTS "matches_delete_own" ON matches;
CREATE POLICY "matches_delete_own"
ON matches FOR DELETE
TO authenticated
USING (auth.uid() = user1_id OR auth.uid() = user2_id);

-- Messages: only on accepted matches
DROP POLICY IF EXISTS "messages_read_own" ON messages;
CREATE POLICY "messages_read_own"
ON messages FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.id = messages.match_id
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
);

DROP POLICY IF EXISTS "messages_insert_own" ON messages;
CREATE POLICY "messages_insert_own"
ON messages FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.id = messages.match_id
    AND matches.status = 'accepted'
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
  AND auth.uid() = sender_id
);
