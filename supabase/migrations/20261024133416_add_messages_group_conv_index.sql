CREATE INDEX IF NOT EXISTS idx_messages_group_conversation_id
  ON public.messages (group_conversation_id, created_at);