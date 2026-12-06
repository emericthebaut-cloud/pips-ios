/*
# Revert: remove flash alert 15-minute expiration

1. Purpose
- Undo the automatic expiration of flash alerts after 15 minutes.
- Flash alerts will now remain visible until manually deleted or a match is made.

2. Changes
- Unschedule the pg_cron job "cleanup-expired-flash-alerts".
- Drop the function cleanup_expired_flash_alerts().
*/

SELECT cron.unschedule('cleanup-expired-flash-alerts');

DROP FUNCTION IF EXISTS public.cleanup_expired_flash_alerts();
