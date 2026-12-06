/*
# Enforce single active flash alert per user with unique constraint + advisory lock

1. Problem
- The `create_flash_alert` function has a race condition: two concurrent calls
  both pass the cooldown check and both insert, creating two alerts.
- This is why a "second alert" appears right after the first one.

2. Changes
- Add a UNIQUE constraint on `creator_id` in `flash_alerts` so a user can only
  have ONE alert row at any time. This makes it physically impossible to have
  two alerts simultaneously.
- Update `create_flash_alert` to use `pg_advisory_xact_lock` keyed on the
  caller's user ID hash, so concurrent calls serialize instead of racing.
- The function now deletes old alerts + creates the new one inside the lock,
  guaranteeing only one alert exists per user.

3. Security
- Same SECURITY DEFINER + 30-minute cooldown as before.
- Advisory lock prevents race conditions at the database level.
- Unique constraint is the hard backstop: even if the lock fails, the DB
  rejects the second insert.
*/

-- First, remove existing duplicate alerts (keep only the most recent per creator)
DELETE FROM flash_alerts
WHERE id NOT IN (
  SELECT DISTINCT ON (creator_id) id
  FROM flash_alerts
  ORDER BY creator_id, created_at DESC
);

-- Add unique constraint: one alert per creator at a time
CREATE UNIQUE INDEX IF NOT EXISTS flash_alerts_creator_unique
ON flash_alerts (creator_id);

CREATE OR REPLACE FUNCTION public.create_flash_alert(
  p_message text,
  p_venue text DEFAULT '',
  p_game_time text DEFAULT '',
  p_players_needed int DEFAULT 2,
  p_game_type text DEFAULT '1v1'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
  v_last_created timestamptz;
  v_old_ids uuid[];
  v_lock_key bigint;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Advisory lock keyed on caller ID hash so concurrent calls serialize
  v_lock_key := hashtext(v_caller_id::text);
  PERFORM pg_advisory_xact_lock(v_lock_key);

  -- Check cooldown: no more than one alert per 30 minutes per user
  SELECT created_at INTO v_last_created
  FROM flash_alerts
  WHERE creator_id = v_caller_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_created IS NOT NULL AND now() - v_last_created < interval '30 minutes' THEN
    RAISE EXCEPTION 'Cooldown: vous devez attendre 30 minutes entre chaque alerte flash';
  END IF;

  -- Clean up caller's previous alerts atomically
  SELECT array_agg(id) INTO v_old_ids FROM flash_alerts WHERE creator_id = v_caller_id;
  IF v_old_ids IS NOT NULL THEN
    DELETE FROM flash_responses WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM matches WHERE flash_alert_id = ANY(v_old_ids) AND status = 'pending';
    DELETE FROM flash_alerts WHERE id = ANY(v_old_ids);
  END IF;

  -- Create the new alert
  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type)
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_flash_alert TO authenticated;
