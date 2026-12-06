/*
# Auto-delete orphaned flash alerts + fix RLS deletion

1. Problem
- When a user deletes a conversation (match), the flash_alert row often survives
  because the RLS DELETE policy only allows the creator to delete it.
- The responder trying to delete gets a silent RLS failure, the alert stays,
  and it reappears in the Flash Table since its match is gone but the alert lives.
- The FK constraint matches_flash_alert_id_fkey uses ON DELETE SET NULL, so
  deleting the alert first doesn't remove the match either.

2. Changes
- Add a trigger that auto-deletes a flash_alert when its last match is deleted.
  The trigger runs as SECURITY DEFINER (function owner), bypassing RLS, so it
  works regardless of who initiated the delete.
- Add a new RLS DELETE policy on flash_alerts allowing any participant of a
  match linked to that alert to delete it (not just the creator).
- Change the FK constraint from ON DELETE SET NULL to ON DELETE CASCADE so
  deleting an alert also removes its matches and responses cleanly.

3. Security
- The trigger only deletes the flash_alert when zero matches remain for it.
- The new RLS policy allows deletion only by users who are participants in
  a match linked to that alert (user1 or user2), not arbitrary users.
*/

-- Drop old FK and recreate with CASCADE
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_flash_alert_id_fkey;
ALTER TABLE matches ADD CONSTRAINT matches_flash_alert_id_fkey
  FOREIGN KEY (flash_alert_id) REFERENCES flash_alerts(id) ON DELETE CASCADE;

-- Allow any match participant to delete the linked flash alert
DROP POLICY IF EXISTS "flash_alerts_delete_own" ON flash_alerts;
DROP POLICY IF EXISTS "flash_alerts_delete_on_accepted_match" ON flash_alerts;

CREATE POLICY "flash_alerts_delete_creator"
ON flash_alerts FOR DELETE
TO authenticated
USING (auth.uid() = creator_id);

CREATE POLICY "flash_alerts_delete_match_participant"
ON flash_alerts FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.flash_alert_id = flash_alerts.id
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
);

-- Auto-delete flash_alert when its last match is removed
CREATE OR REPLACE FUNCTION public.cleanup_orphaned_flash_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert_id uuid;
BEGIN
  -- Only interested in DELETE events on matches
  IF TG_OP = 'DELETE' THEN
    v_alert_id := (OLD).flash_alert_id;
    IF v_alert_id IS NOT NULL THEN
      -- If no more matches reference this alert, delete it
      DELETE FROM flash_alerts
      WHERE id = v_alert_id
      AND NOT EXISTS (
        SELECT 1 FROM matches WHERE matches.flash_alert_id = v_alert_id
      );
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS matches_delete_cleanup_flash ON matches;

CREATE TRIGGER matches_delete_cleanup_flash
AFTER DELETE ON matches
FOR EACH ROW
EXECUTE FUNCTION public.cleanup_orphaned_flash_alerts();
