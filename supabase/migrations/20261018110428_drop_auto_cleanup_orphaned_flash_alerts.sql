/*
# Keep flash alert alive after passing a responder (1v1)

## Problem
The trigger `matches_delete_cleanup_flash` auto-deletes a flash_alert when
no more `matches` rows reference it. In 1v1 mode, when the creator passes a
responder, the responder's pending match is deleted — and since it's the only
match on the alert, the trigger deletes the entire flash_alert, killing it
for all other potential responders even though no match has been made.

## Fix
Drop the `matches_delete_cleanup_flash` trigger and its function
`cleanup_orphaned_flash_alerts()`. Flash alerts now remain active until the
creator explicitly deletes them or forms a match/group. The frontend already
handles explicit alert deletion (handleDeleteAlert) and cleans up pending
matches on selection, so the auto-cleanup is no longer needed.

## Security
No RLS policy changes. Deletion of flash_alerts stays controlled by existing
policies (creator + match participant).
*/

DROP TRIGGER IF EXISTS matches_delete_cleanup_flash ON matches;
DROP FUNCTION IF EXISTS public.cleanup_orphaned_flash_alerts();
