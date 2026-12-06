/*
# Fix infinite recursion in group_conversation_participants RLS

## Problem
The SELECT policy on group_conversation_participants checks membership by
querying group_conversation_participants itself, causing infinite recursion:
  select_own_participation -> EXISTS(SELECT ... FROM group_conversation_participants ...)
This produces error 42P17 "infinite recursion detected in policy" and breaks
all group conversation loading.

## Fix
Break the recursion cycle:
1. group_conversation_participants SELECT: only auth.uid() = user_id (own rows).
   No cross-table query, no self-reference.
2. group_conversations SELECT: created_by = auth.uid() OR EXISTS on
   group_conversation_participants where user_id = auth.uid() AND left_at IS NULL.
   This queries group_conversation_participants, which has a simple own-row
   policy — no recursion.

The app already filters departed groups client-side using the user's own
participation rows, so restricting the participants SELECT to own rows is
sufficient. The app loads full participant lists via the group_conversations
query (which returns groups the user can see), then fetches participant
profiles separately.

## Security
No grants changed. RLS stays enabled.
*/

-- 1. group_conversation_participants: SELECT — own rows only (no recursion)
DROP POLICY IF EXISTS "select_own_participation" ON group_conversation_participants;
CREATE POLICY "select_own_participation"
ON group_conversation_participants FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- 2. group_conversations: SELECT — creator or active participant
--    This queries group_conversation_participants (simple own-row policy, no recursion)
DROP POLICY IF EXISTS "select_group_conversations" ON group_conversations;
CREATE POLICY "select_group_conversations"
ON group_conversations FOR SELECT
TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM group_conversation_participants gcp
    WHERE gcp.group_conversation_id = group_conversations.id
      AND gcp.user_id = auth.uid()
      AND gcp.left_at IS NULL
  )
);
