/*
# Make group_conversations.flash_alert_id nullable

## Problem
group_conversations.flash_alert_id has a NOT NULL constraint but its foreign key
uses ON DELETE SET NULL. When a flash alert is deleted (manually by the creator
or by the cleanup function), Postgres tries to SET NULL the flash_alert_id in
group_conversations, which violates NOT NULL and causes an error. This prevents
the creator from deleting their own chouette alert.

## Fix
Drop the NOT NULL constraint on group_conversations.flash_alert_id so that
ON DELETE SET NULL works correctly. The group conversation (and its messages)
survive even after the flash alert is deleted.
*/
ALTER TABLE group_conversations ALTER COLUMN flash_alert_id DROP NOT NULL;
