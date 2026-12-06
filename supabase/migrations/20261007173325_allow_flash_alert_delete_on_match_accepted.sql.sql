/*
# Allow flash alert deletion when a match is accepted

1. Changes
- Add a new DELETE policy on flash_alerts that allows any authenticated user
  who is a participant in an accepted match linked to that flash alert to delete it.
- This enables the app to automatically remove the flash alert once the creator
  has matched with a player and started a conversation.

2. Security
- The existing creator-only delete policy remains.
- The new policy checks that the authenticated user is either user1_id or user2_id
  in a match with status = 'accepted' and the same flash_alert_id.
- flash_responses cascade on delete; matches.flash_alert_id is SET NULL on delete,
  so conversations are preserved.
*/

DROP POLICY IF EXISTS "flash_alerts_delete_on_accepted_match" ON flash_alerts;
CREATE POLICY "flash_alerts_delete_on_accepted_match"
ON flash_alerts FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.flash_alert_id = flash_alerts.id
    AND matches.status = 'accepted'
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
);
