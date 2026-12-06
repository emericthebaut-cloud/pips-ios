/*
# Make messages.match_id nullable for group conversations

## Problem
The `messages.match_id` column has a NOT NULL constraint. When a user sends a message
in a group conversation (chouette mode), the app sets `group_conversation_id` but not
`match_id` — the insert fails because `match_id` cannot be null.

## Fix
Drop the NOT NULL constraint on `messages.match_id` so group messages can be stored
with only `group_conversation_id` set.
*/

ALTER TABLE messages ALTER COLUMN match_id DROP NOT NULL;
