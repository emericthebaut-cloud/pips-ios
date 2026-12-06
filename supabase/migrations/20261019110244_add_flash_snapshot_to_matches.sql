/*
# Snapshot flash alert details onto matches

## Purpose
When a 1v1 flash alert is matched, we want to delete the alert (so it leaves
the feed) but keep the alert's message/venue/time visible in the chat preview.
Today those details are pulled from `flash_alerts` at render time, so deleting
the alert erases the chat subtitle. This migration adds snapshot columns to
`matches` so the details survive the alert deletion.

## Changes
1. New columns on `matches` (all nullable, optional):
   - `flash_message` (text) — the alert's message line
   - `flash_venue`  (text) — the alert's venue
   - `flash_time`   (text) — the alert's game time

2. No RLS/policy changes — existing `matches_*_participants` policies already
   cover SELECT/INSERT/UPDATE for both participants, and these columns are
   populated by the creator (a participant) at match time.

## Notes
- Columns are nullable so existing rows are unaffected.
- The app will populate them when creating/accepting a 1v1 match, then delete
  the source `flash_alerts` row. The chat preview reads these snapshot columns
  as a fallback when the alert row is gone.
*/

ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS flash_message text,
  ADD COLUMN IF NOT EXISTS flash_venue  text,
  ADD COLUMN IF NOT EXISTS flash_time   text;