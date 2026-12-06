/*
# Lower minimum players_needed from 3 to 2

1. Changes
- Drop the existing CHECK constraint `players_needed >= 3` on `flash_alerts`
- Add a new CHECK constraint `players_needed >= 2` so the total can be 2
2. Security
- No RLS or policy changes
3. Notes
- The app selector lets users pick how many players they need (minimum 2).
  Previously the code added +1 before inserting, and the DB required >= 3.
  Now the selector value is stored directly, and the DB accepts >= 2.
*/

ALTER TABLE flash_alerts DROP CONSTRAINT IF EXISTS flash_alerts_players_needed_check;
ALTER TABLE flash_alerts ADD CONSTRAINT flash_alerts_players_needed_check CHECK (players_needed >= 2);
