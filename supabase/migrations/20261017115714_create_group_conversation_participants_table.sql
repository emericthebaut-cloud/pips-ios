/*
# Add group conversation participants tracking

## Purpose
Allow each participant to leave a group conversation individually without
deleting the conversation for other members. Previously, the only way to
remove a group conversation was to delete it entirely, which removed it
for everyone.

## New Table
- `group_conversation_participants`
  - `id` (uuid, PK)
  - `group_conversation_id` (uuid, FK -> group_conversations, CASCADE)
  - `user_id` (uuid, FK -> auth.users, CASCADE)
  - `left_at` (timestamptz, nullable — null means still a member)
  - `created_at` (timestamptz, default now())
  - UNIQUE constraint on (group_conversation_id, user_id) to prevent duplicates

## Security
- RLS enabled on the new table
- Users can read their own participation records
- Users can insert their own participation records
- Users can update their own records (to set left_at)

## Important Notes
1. Existing participants are not backfilled — the table starts empty,
   meaning all current members are considered active (left_at is null
   by default, and absence of a row means "not tracked as left").
2. The frontend filters out conversations where the user has a row with
   left_at IS NOT NULL.
*/

CREATE TABLE IF NOT EXISTS group_conversation_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_conversation_id uuid NOT NULL REFERENCES group_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  left_at timestamptz,
  created_at timestamptz DEFAULT now(),
  UNIQUE (group_conversation_id, user_id)
);

ALTER TABLE group_conversation_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_participation" ON group_conversation_participants;
CREATE POLICY "select_own_participation"
ON group_conversation_participants FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_participation" ON group_conversation_participants;
CREATE POLICY "insert_own_participation"
ON group_conversation_participants FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_participation" ON group_conversation_participants;
CREATE POLICY "update_own_participation"
ON group_conversation_participants FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
