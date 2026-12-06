/*
# Link flash alerts to chat matches

1. Changes
- Add `flash_alert_id` column to `matches` table (nullable, references flash_alerts)
- When a VIP broadcasts a flash alert, the app creates pending matches with all other players,
  each linked to the flash alert via this column.
- Players receive the alert as a chat notification they can accept or decline.
- Accepting/declining works through the existing match status system (pending → accepted/declined).

2. Security
- No new policies needed: existing matches policies already handle read/insert/update.
- The creator (user1_id) inserts the match, the receiver (user2_id) updates the status.

3. Notes
- `flash_alert_id` is nullable so regular matches (non-flash) are unaffected.
- ON DELETE SET NULL so deleting a flash alert doesn't delete the conversations.
*/

ALTER TABLE matches ADD COLUMN IF NOT EXISTS flash_alert_id uuid REFERENCES flash_alerts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_matches_flash_alert_id ON matches(flash_alert_id) WHERE flash_alert_id IS NOT NULL;
