/*
# Add GPS coordinates to profiles

## Changes
1. New columns on `profiles`:
   - `latitude` (double precision, nullable) — user's GPS latitude
   - `longitude` (double precision, nullable) — user's GPS longitude
   Both are nullable so existing profiles are not broken. Users who complete onboarding
   from now on will have their coordinates saved.

2. No RLS policy changes — existing `profiles_read_all` (SELECT true for authenticated)
   and `profiles_update_own` / `profiles_insert_own` already cover the new columns.

## Notes
- Coordinates are stored as plain double precision (not PostGIS geography) to keep things
  simple. Distance is calculated in the frontend using the Haversine formula.
- PostGIS is available on this project if we later want server-side spatial queries.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS longitude double precision;
