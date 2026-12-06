/*
# Create group_conversations table for chouette mode

## Purpose
In "chouette" game type, when all required players have accepted the flash alert,
a group conversation is automatically created so all players can chat together.

## New Tables
- `group_conversations`: stores group chats linked to a flash alert
  - id, flash_alert_id (unique), created_by, created_at

## Modified Tables
- `messages`: add group_conversation_id column for group chat messages

## Security
- RLS enabled on group_conversations with membership checks
- Message policies updated to allow group conversation members
*/

CREATE TABLE IF NOT EXISTS group_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flash_alert_id uuid UNIQUE NOT NULL REFERENCES flash_alerts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE group_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_group_conversations" ON group_conversations;
CREATE POLICY "select_group_conversations"
ON group_conversations FOR SELECT
TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM flash_responses fr
    WHERE fr.flash_alert_id = group_conversations.flash_alert_id
      AND fr.responder_id = auth.uid()
      AND fr.status = 'accepted'
  )
);

DROP POLICY IF EXISTS "insert_group_conversations" ON group_conversations;
CREATE POLICY "insert_group_conversations"
ON group_conversations FOR INSERT
TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "update_group_conversations" ON group_conversations;
CREATE POLICY "update_group_conversations"
ON group_conversations FOR UPDATE
TO authenticated
USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "delete_group_conversations" ON group_conversations;
CREATE POLICY "delete_group_conversations"
ON group_conversations FOR DELETE
TO authenticated
USING (created_by = auth.uid());

ALTER TABLE messages ADD COLUMN IF NOT EXISTS group_conversation_id uuid REFERENCES group_conversations(id) ON DELETE CASCADE;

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
  OR
  EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND (
        gc.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM flash_responses fr
          WHERE fr.flash_alert_id = gc.flash_alert_id
            AND fr.responder_id = auth.uid()
            AND fr.status = 'accepted'
        )
      )
  )
);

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
  OR
  EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND (
        gc.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM flash_responses fr
          WHERE fr.flash_alert_id = gc.flash_alert_id
            AND fr.responder_id = auth.uid()
            AND fr.status = 'accepted'
        )
      )
  )
);

DROP POLICY IF EXISTS "delete_group_messages" ON messages;
CREATE POLICY "delete_group_messages"
ON messages FOR DELETE
TO authenticated
USING (
  messages.sender_id = auth.uid()
  OR
  EXISTS (
    SELECT 1 FROM group_conversations gc
    WHERE gc.id = messages.group_conversation_id
      AND gc.created_by = auth.uid()
  )
);
