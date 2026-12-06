/*
# Create flash_alerts_total counter table and trigger

1. New Tables
- `admin_counters` — single-row counter table for admin statistics persistence:
  - `id` (int, primary key, always 1)
  - `flash_alerts_total` (int, not null, default 0): cumulative count of flash alerts ever created
  - `flash_alerts_today` (int, not null, default 0): count of flash alerts created today
  - `flash_alerts_today_date` (date): the date for which flash_alerts_today is counted
2. Security
- Enable RLS on admin_counters.
- No grants to anon or authenticated: this table is only modified by the SECURITY DEFINER trigger
  and read by the SECURITY DEFINER get_admin_stats() function. No direct client access.
3. New Functions
- `increment_flash_alert_counter()` — SECURITY DEFINER trigger function that:
  - On INSERT into flash_alerts: increments flash_alerts_total by the number of inserted rows,
    and resets/increments flash_alerts_today if the date has changed.
4. New Triggers
- `trg_flash_alerts_count` — AFTER INSERT ON flash_alerts, calls increment_flash_alert_counter().
5. Backfill
- Initialize flash_alerts_total to the current count of rows in flash_alerts (may be 0 if all expired).
- Since flash_alerts are deleted after use, we also count historical matches that have a flash_alert_id
  to estimate past alerts. We use the max of (current flash_alerts count, distinct flash_alert_ids in matches).
*/

CREATE TABLE IF NOT EXISTS admin_counters (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  flash_alerts_total int NOT NULL DEFAULT 0,
  flash_alerts_today int NOT NULL DEFAULT 0,
  flash_alerts_today_date date
);

ALTER TABLE admin_counters ENABLE ROW LEVEL SECURITY;

-- Ensure the single row exists
INSERT INTO admin_counters (id, flash_alerts_total, flash_alerts_today, flash_alerts_today_date)
VALUES (1, 0, 0, NULL)
ON CONFLICT (id) DO NOTHING;

-- Backfill: count distinct flash_alert_ids from matches (historical) + current flash_alerts
DO $$
DECLARE
  historical_count int;
  current_count int;
  best_estimate int;
BEGIN
  SELECT count(DISTINCT flash_alert_id) INTO historical_count
  FROM matches WHERE flash_alert_id IS NOT NULL;

  SELECT count(*) INTO current_count FROM flash_alerts;

  best_estimate := GREATEST(historical_count, current_count);

  -- Only update if the stored value is lower than our estimate
  UPDATE admin_counters
  SET flash_alerts_total = GREATEST(flash_alerts_total, best_estimate)
  WHERE id = 1 AND flash_alerts_total < best_estimate;
END $$;

-- Trigger function to increment counters on INSERT
CREATE OR REPLACE FUNCTION public.increment_flash_alert_counter()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today_date date := CURRENT_DATE;
  stored_date date;
  current_total int;
BEGIN
  SELECT flash_alerts_today_date INTO stored_date FROM admin_counters WHERE id = 1 FOR UPDATE;

  IF stored_date IS NULL OR stored_date <> today_date THEN
    -- New day: reset today counter
    UPDATE admin_counters
    SET
      flash_alerts_today = 1,
      flash_alerts_today_date = today_date,
      flash_alerts_total = flash_alerts_total + 1
    WHERE id = 1;
  ELSE
    -- Same day: increment both
    UPDATE admin_counters
    SET
      flash_alerts_today = flash_alerts_today + 1,
      flash_alerts_total = flash_alerts_total + 1
    WHERE id = 1;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_flash_alert_counter() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_flash_alerts_count ON flash_alerts;
CREATE TRIGGER trg_flash_alerts_count
AFTER INSERT ON flash_alerts
FOR EACH ROW EXECUTE FUNCTION public.increment_flash_alert_counter();
