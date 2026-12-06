/*
# Auto-create group conversation for chouette mode

## Purpose
When a flash alert is game_type = 'chouette' and all required players have accepted,
automatically create a group conversation and 'accepted' match rows for all players,
then delete the flash alert (same cleanup pattern as 1v1 selection).

## How it works
1. A trigger function fires AFTER INSERT or UPDATE on flash_responses
2. It checks if the alert is chouette type
3. Counts accepted responses + 1 (creator) >= players_needed
4. If so, creates a group_conversation row
5. Creates 'accepted' match rows for each accepted responder (linking to flash_alert_id)
6. Deletes the flash alert (cascade cleans up flash_responses)
7. The group_conversation survives because it references the alert via ON DELETE CASCADE
   — wait, that would delete the group_conversation too.

## Fix
We need to detach the group_conversation from the flash alert before deleting it,
OR not delete the flash alert. Better approach: don't delete the flash alert for chouette.
Instead, the FlashTable already filters out alerts that have matched responders.
We'll handle visibility in the frontend by checking if a group_conversation exists.

Actually, the simplest approach: create the group_conversation, create accepted matches
for all responders, then NULL out the flash_alert reference on matches before deleting
the alert. But matches.flash_alert_id has ON DELETE CASCADE too.

## Final approach
- Create group_conversation linked to flash_alert_id
- Create accepted match rows for each responder with flash_alert_id
- Delete the flash alert — this cascades to flash_responses (good) and would cascade
  to group_conversations and matches (bad)

So we need to NOT use cascade. Let's use ON DELETE SET NULL for the FK.

## Migration changes
1. Drop FK constraints on matches.flash_alert_id and group_conversations.flash_alert_id
2. Recreate them with ON DELETE SET NULL
3. Create the trigger function
4. Create the trigger on flash_responses
*/

-- Fix FK constraints to allow flash_alert deletion without cascading to matches/group
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_flash_alert_id_fkey;
ALTER TABLE matches ADD CONSTRAINT matches_flash_alert_id_fkey
  FOREIGN KEY (flash_alert_id) REFERENCES flash_alerts(id) ON DELETE SET NULL;

ALTER TABLE group_conversations DROP CONSTRAINT IF EXISTS group_conversations_flash_alert_id_fkey;
ALTER TABLE group_conversations ADD CONSTRAINT group_conversations_flash_alert_id_fkey
  FOREIGN KEY (flash_alert_id) REFERENCES flash_alerts(id) ON DELETE SET NULL;

-- Also fix flash_responses to not cascade (so we can check status before alert deletion)
-- Actually flash_responses should cascade — when alert is deleted, responses are gone
-- That's fine because we've already created matches and group_conversation

-- Trigger function
CREATE OR REPLACE FUNCTION auto_create_chouette_group()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert flash_alerts%ROWTYPE;
  v_accepted_count integer;
  v_total integer;
  v_group_id uuid;
  v_responder_id uuid;
BEGIN
  -- Get the flash alert
  SELECT * INTO v_alert FROM flash_alerts WHERE id = NEW.flash_alert_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- Only for chouette mode
  IF v_alert.game_type != 'chouette' THEN RETURN NEW; END IF;

  -- Check if group conversation already exists (avoid duplicate)
  SELECT id INTO v_group_id FROM group_conversations WHERE flash_alert_id = v_alert.id;
  IF FOUND THEN RETURN NEW; END IF;

  -- Count accepted responses
  SELECT COUNT(*) INTO v_accepted_count
  FROM flash_responses
  WHERE flash_alert_id = v_alert.id AND status = 'accepted';

  -- Total = accepted responders + 1 (creator)
  v_total := v_accepted_count + 1;

  -- Check if we have enough players
  IF v_total >= v_alert.players_needed THEN
    -- Create group conversation
    INSERT INTO group_conversations (flash_alert_id, created_by)
    VALUES (v_alert.id, v_alert.creator_id)
    RETURNING id INTO v_group_id;

    -- Create accepted match rows for each accepted responder
    FOR v_responder_id IN
      SELECT responder_id FROM flash_responses
      WHERE flash_alert_id = v_alert.id AND status = 'accepted'
    LOOP
      -- Only create match if it doesn't already exist
      IF NOT EXISTS (
        SELECT 1 FROM matches
        WHERE flash_alert_id = v_alert.id
          AND user2_id = v_responder_id
      ) THEN
        INSERT INTO matches (user1_id, user2_id, status, flash_alert_id)
        VALUES (v_alert.creator_id, v_responder_id, 'accepted', v_alert.id);
      END IF;
    END LOOP;

    -- Delete the flash alert (cascade removes flash_responses)
    -- group_conversations and matches survive due to ON DELETE SET NULL
    DELETE FROM flash_alerts WHERE id = v_alert.id;
  END IF;

  RETURN NEW;
END;
$$;

-- Create trigger
DROP TRIGGER IF EXISTS trigger_auto_create_chouette_group ON flash_responses;
CREATE TRIGGER trigger_auto_create_chouette_group
  AFTER INSERT OR UPDATE OF status ON flash_responses
  FOR EACH ROW
  EXECUTE FUNCTION auto_create_chouette_group();
