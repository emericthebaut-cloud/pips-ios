/*
# Lower minimum players_needed from 2 to 0

## Purpose
The chouette player slider now starts at 0 to let the user pick any number.
The database CHECK constraint required players_needed >= 2, which would reject
values of 0 or 1. We lower it to >= 0 to match the slider range.

## Changes
- Drop the existing CHECK constraint players_needed >= 2
- Add a new CHECK constraint players_needed >= 0
*/
ALTER TABLE flash_alerts DROP CONSTRAINT IF EXISTS flash_alerts_players_needed_check;
ALTER TABLE flash_alerts ADD CONSTRAINT flash_alerts_players_needed_check CHECK (players_needed >= 0);
