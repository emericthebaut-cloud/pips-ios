/*
# Add message_id column to user_reports for chat message reporting

1. Modified Tables
- `user_reports`: add nullable `message_id` column (uuid, references `messages` table, ON DELETE SET NULL)
  so that users can report individual chat messages in addition to reporting users.

2. Security
- No new policies needed — existing `insert_own_reports` policy already allows authenticated users
  to insert reports where `reporter_id = auth.uid()`. The new column is included in the existing
  INSERT grant since `GRANT INSERT ON user_reports TO authenticated` covers all columns.
- No RLS changes required.
*/

ALTER TABLE user_reports
  ADD COLUMN IF NOT EXISTS message_id uuid REFERENCES messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_user_reports_message ON user_reports(message_id) WHERE message_id IS NOT NULL;
