/*
# Drop match push trigger to prevent insert failures

## Purpose
The trigger on match inserts may be blocking match creation when running
under the authenticated role. Push notifications for match requests will
instead be sent from the frontend after the insert succeeds.

## Changes
1. Drop the on_match_insert_push_notify trigger.
2. Drop the notify_match_recipient function.
*/

DROP TRIGGER IF EXISTS on_match_insert_push_notify ON matches;
DROP FUNCTION IF EXISTS notify_match_recipient();
