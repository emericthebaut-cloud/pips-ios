/*
# Add title column to group_conversations

Stores the flash alert message so the group name survives after the alert
is deleted (flash_alert_id becomes NULL).
*/

ALTER TABLE group_conversations ADD COLUMN IF NOT EXISTS title text;

-- Populate existing rows from flash_alerts where still possible
UPDATE group_conversations gc
SET title = fa.message
FROM flash_alerts fa
WHERE gc.flash_alert_id = fa.id
  AND gc.title IS NULL;

-- Backfill remaining NULLs with a default
UPDATE group_conversations SET title = 'Groupe' WHERE title IS NULL;
