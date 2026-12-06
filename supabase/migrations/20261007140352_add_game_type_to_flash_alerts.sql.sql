/*
# Add game_type column to flash_alerts

1. Changes
- Add `game_type` column to `flash_alerts` table: '1v1' or 'chouette'
- Defaults to '1v1' so existing rows (if any) are unaffected
- The message field is now auto-generated from game_type + time instead of free text

2. Security
- No policy changes needed
*/

ALTER TABLE flash_alerts ADD COLUMN IF NOT EXISTS game_type text NOT NULL DEFAULT '1v1' CHECK (game_type IN ('1v1', 'chouette'));
