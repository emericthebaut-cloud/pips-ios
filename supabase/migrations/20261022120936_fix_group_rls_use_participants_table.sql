/*
# Fix group RLS policies to use participants table instead of flash_responses

## Problem
After forming a chouette/tournoi group, the flash_alert is deleted (to clean
up non-selected players). This cascades and deletes all flash_responses.
But every RLS policy on group_conversations, group_conversation_participants,
and group messages checks membership via flash_responses — so selected players
lose all access to the group conversation, its messages, and can't send new
messages. Only the creator (checked via created_by) can still see the group.

## Fix
Replace all flash_responses-based membership checks with
group_conversation_participants (where left_at IS NULL). This table is
populated by create_chouette_group and survives the alert deletion because
it references group_conversations, not flash_alerts.

### Policies updated:
1. group_conversations SELECT: creator OR active participant
2. group_conversations DELETE: creator OR active participant
3. group_conversation_participants SELECT: own row OR active participant in the group
4. messages SELECT (group): match participant OR creator OR active group participant
5. messages INSERT (group): match participant OR creator OR active group participant
6. messages DELETE (group): sender OR creator OR active group participant

## Security
No new grants. RLS stays enabled on all tables. The membership check is now
stricter (must be in participants table with left_at IS NULL) and independent
of flash_responses lifecycle.
*/

-- 1. group_conversations: SELECT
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

-- 2. group_conversations: DELETE (any active participant can delete)
DROP POLICY IF EXISTS "delete_group_conversations" ON group_conversations;
CREATE POLICY "delete_group_conversations"
ON group_conversations FOR DELETE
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

-- 3. group_conversation_participants: SELECT
-- A user can see their own row OR any row in a group they're an active member of
DROP POLICY IF EXISTS "select_own_participation" ON group_conversation_participants;
CREATE POLICY "select_own_participation"
ON group_conversation_participants FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM group_conversation_participants gcp2
    WHERE gcp2.group_conversation_id = group_conversation_participants.group_conversation_id
      AND gcp2.user_id = auth.uid()
      AND gcp2.left_at IS NULL
  )
);

-- 4. messages: SELECT (group messages)
DROP POLICY IF EXISTS "select_group_messages" ON messages;
CREATE POLICY "select_group_messages"
ON messages FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches m
    WHERE m.id = messages.match_id
      AND (m.user1_id = auth.uid() OR m.user2_id = auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND (
        gc.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM group_conversation_participants gcp
          WHERE gcp.group_conversation_id = gc.id
            AND gcp.user_id = auth.uid()
            AND gcp.left_at IS NULL
        )
      )
  )
);

-- 5. messages: INSERT (group messages)
DROP POLICY IF EXISTS "insert_group_messages" ON messages;
CREATE POLICY "insert_group_messages"
ON messages FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM matches m
    WHERE m.id = messages.match_id
      AND (m.user1_id = auth.uid() OR m.user2_id = auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND (
        gc.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM group_conversation_participants gcp
          WHERE gcp.group_conversation_id = gc.id
            AND gcp.user_id = auth.uid()
            AND gcp.left_at IS NULL
        )
      )
  )
);

-- 6. messages: DELETE (group messages)
DROP POLICY IF EXISTS "delete_group_messages" ON messages;
CREATE POLICY "delete_group_messages"
ON messages FOR DELETE
TO authenticated
USING (
  sender_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND (
        gc.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM group_conversation_participants gcp
          WHERE gcp.group_conversation_id = gc.id
            AND gcp.user_id = auth.uid()
            AND gcp.left_at IS NULL
        )
      )
  )
);
