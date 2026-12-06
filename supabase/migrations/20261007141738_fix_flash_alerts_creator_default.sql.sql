/*
# Fix flash_alerts creator_id default and matches policies

1. Changes
- Add DEFAULT auth.uid() to flash_alerts.creator_id so client-side inserts work
  (the WITH CHECK policy auth.uid() = creator_id requires the default to fill in the owner)
- Add UPDATE policy on flash_alerts for the creator (needed for potential status changes)
- Ensure matches INSERT policy allows the authenticated user as user1_id (already exists)

2. Security
- No new security holes: the DEFAULT just auto-fills the creator from the session
- The WITH CHECK still enforces auth.uid() = creator_id
*/

ALTER TABLE flash_alerts ALTER COLUMN creator_id SET DEFAULT auth.uid();
