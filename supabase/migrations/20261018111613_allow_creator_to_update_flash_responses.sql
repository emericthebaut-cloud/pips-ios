/*
# Allow flash alert creator to update responses on their alert

## Problem
When a 1v1 alert creator passes a responder, the frontend tries to mark that
responder's flash_responses row as 'declined' so the responder's name is
removed from the "Choisir" list. But the existing UPDATE policy
`flash_responses_update_own` requires `auth.uid() = responder_id`, so the
creator's update is silently blocked by RLS and the responder stays in the
list.

## Fix
Add a new UPDATE policy `flash_responses_update_alert_creator` that allows
the creator of the linked flash_alert to update any flash_responses row on
that alert. This is consistent with the creator already being able to delete
the alert and select responders.

## Security
- The creator can only update responses on alerts they own (via the EXISTS
  check against flash_alerts.creator_id).
- The responder can still update their own response (existing policy kept).
- No new INSERT/DELETE/SELECT privileges are granted.
*/

DROP POLICY IF EXISTS "flash_responses_update_alert_creator" ON flash_responses;
CREATE POLICY "flash_responses_update_alert_creator"
ON flash_responses FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM flash_alerts
    WHERE flash_alerts.id = flash_responses.flash_alert_id
    AND flash_alerts.creator_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM flash_alerts
    WHERE flash_alerts.id = flash_responses.flash_alert_id
    AND flash_alerts.creator_id = auth.uid()
  )
);
