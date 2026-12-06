/*
# Allow creator to update flash_alerts (for Bye toggle)

## Purpose
The organizer needs to toggle `bye_participates` on the Tableau page just
before launching the draw. Currently flash_alerts has no UPDATE policy,
so client-side updates are blocked by RLS.

## Security
- New UPDATE policy: only the alert creator (auth.uid() = creator_id) can
  update their own flash_alerts rows.
- WITH CHECK ensures the creator_id cannot be changed to another user.
- Only the `bye_participates` column is updated by the app, but the policy
  is generic (any column) since the creator already owns the row.
*/

DROP POLICY IF EXISTS "flash_alerts_update_creator" ON flash_alerts;
CREATE POLICY "flash_alerts_update_creator"
ON flash_alerts FOR UPDATE
TO authenticated
USING (auth.uid() = creator_id)
WITH CHECK (auth.uid() = creator_id);
