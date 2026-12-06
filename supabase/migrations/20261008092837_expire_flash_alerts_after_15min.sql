/*
# Expire flash alerts after 15 minutes without a match

1. Purpose
- Flash alerts are meant to be instant "who's available right now" broadcasts.
- If no one accepts within 15 minutes, the alert is stale and should be removed
  from everyone's Flash Table automatically.

2. Changes
- Create a function `cleanup_expired_flash_alerts()` that deletes flash_alerts
  older than 15 minutes which have NO accepted match.
- Register it as a cron job using pg_cron (every 1 minute) so stale alerts are
  purged server-side without client intervention.
- The function is SECURITY DEFINER so it can delete rows regardless of RLS.

3. Security
- The function only deletes rows where created_at is older than 15 minutes AND
  no accepted match exists for that alert. Accepted matches are preserved.
- Runs as the function owner (postgres), bypassing RLS — safe because the
  deletion criteria are purely time-based and match-status-based, not user-input.
*/

-- Enable pg_cron if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.cleanup_expired_flash_alerts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM flash_alerts
  WHERE created_at < now() - interval '15 minutes'
    AND NOT EXISTS (
      SELECT 1 FROM matches
      WHERE matches.flash_alert_id = flash_alerts.id
      AND matches.status = 'accepted'
    );
END;
$$;

-- Schedule the cleanup to run every minute
SELECT cron.schedule(
  'cleanup-expired-flash-alerts',
  '* * * * *',
  $$SELECT public.cleanup_expired_flash_alerts()$$
);
