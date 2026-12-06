/*
# Fix cleanup_orphaned_flash_alerts to not delete alerts with group conversations

## Problem
The cleanup_orphaned_flash_alerts() function deletes flash alerts when no more
matches reference them. But if a group_conversation exists for that alert,
deleting the alert triggers ON DELETE SET NULL on group_conversations.flash_alert_id,
which violates the NOT NULL constraint and causes an error.

## Fix
Add a check: don't delete the alert if a group_conversation exists for it.
*/
CREATE OR REPLACE FUNCTION cleanup_orphaned_flash_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $function$
DECLARE
  v_alert_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_alert_id := (OLD).flash_alert_id;
    IF v_alert_id IS NOT NULL THEN
      DELETE FROM flash_alerts
      WHERE id = v_alert_id
      AND NOT EXISTS (
        SELECT 1 FROM matches WHERE matches.flash_alert_id = v_alert_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM group_conversations WHERE group_conversations.flash_alert_id = v_alert_id
      );
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;
