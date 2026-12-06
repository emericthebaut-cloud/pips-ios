DROP POLICY IF EXISTS "delete_group_conversations" ON group_conversations;

CREATE POLICY "delete_group_conversations"
ON group_conversations FOR DELETE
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
