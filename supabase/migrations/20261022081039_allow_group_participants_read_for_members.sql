/*
# Allow group members to read all participants of their conversations

## Problem
The current SELECT policy on group_conversation_participants only lets a user
read their own row (`auth.uid() = user_id`). But when building the participants
list for a group conversation, we need to know which users have left (left_at IS NOT NULL)
across ALL participants of that conversation — not just the current user.

Without this, a departing user's system message ("X a quitté le groupe") is inserted,
but the remaining members still see the departed user in the participant list because
they cannot read other users' participation rows to filter them out.

## Fix
Broaden the SELECT policy so any authenticated user who is a participant of the same
group conversation (creator or accepted responder) can read all participation rows
for that conversation. This is safe because:
  - The data is limited to group_conversation_id + user_id + left_at + created_at
  - Only members of the conversation can see it
  - It's needed to correctly filter departed members from the participant list

## Security
- RLS stays enabled
- SELECT policy broadened to allow reading rows for conversations where the user
  is the creator or has an accepted flash_response on the conversation's flash_alert
- INSERT/UPDATE policies unchanged (still own-row only)
*/
ALTER TABLE group_conversation_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_participation" ON group_conversation_participants;
CREATE POLICY "select_own_participation"
ON group_conversation_participants FOR SELECT
TO authenticated
USING (
  -- User can read their own rows
  auth.uid() = user_id
  -- OR the conversation belongs to a group they're part of (creator or accepted responder)
  OR EXISTS (
    SELECT 1
    FROM group_conversations gc
    LEFT JOIN flash_responses fr ON fr.flash_alert_id = gc.flash_alert_id
      AND fr.responder_id = auth.uid()
      AND fr.status = 'accepted'
    WHERE gc.id = group_conversation_participants.group_conversation_id
      AND (gc.created_by = auth.uid() OR fr.responder_id IS NOT NULL)
  )
);
