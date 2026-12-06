/*
# Add radius_km to flash_alerts

## Changes
1. New column `radius_km` (integer, NOT NULL, default 5) on `flash_alerts`.
   - Stores the geographic targeting radius in kilometers (2, 5, 10, 20).
   - Default is 5km so existing alerts have a sensible value.
2. Updated `create_flash_alert` function to accept `p_radius_km integer` parameter.
   - The new parameter is inserted into the new column.
   - Function is recreated with the same cleanup logic (deletes old alerts from same creator).

## Security
- No RLS policy changes. The column is readable by anyone who can already read flash_alerts,
  and writable only through the SECURITY DEFINER `create_flash_alert` function (owner: postgres).

## Notes
- PostGIS is available but profiles don't store coordinates yet — radius is stored as metadata.
  The frontend displays the radius on each alert card so players know the targeting area.
  Future enhancement: add coordinates to profiles and filter by actual distance.
*/

ALTER TABLE flash_alerts ADD COLUMN IF NOT EXISTS radius_km integer NOT NULL DEFAULT 5;

DROP FUNCTION IF EXISTS create_flash_alert(
  p_message text, p_venue text, p_game_time text, p_players_needed integer, p_game_type text
);

CREATE FUNCTION create_flash_alert(
  p_message text,
  p_venue text,
  p_game_time text,
  p_players_needed integer,
  p_game_type text,
  p_radius_km integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert_id uuid;
  v_caller_id uuid := auth.uid();
  v_old_ids uuid[];
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT array_agg(id) INTO v_old_ids FROM flash_alerts WHERE creator_id = v_caller_id;
  IF v_old_ids IS NOT NULL THEN
    DELETE FROM group_conversations WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM matches WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM flash_responses WHERE flash_alert_id = ANY(v_old_ids);
    DELETE FROM flash_alerts WHERE id = ANY(v_old_ids);
  END IF;

  INSERT INTO flash_alerts (creator_id, message, venue, game_time, players_needed, game_type, radius_km)
  VALUES (v_caller_id, p_message, p_venue, p_game_time, p_players_needed, p_game_type, COALESCE(p_radius_km, 5))
  RETURNING id INTO v_alert_id;

  RETURN v_alert_id;
END;
$$;
