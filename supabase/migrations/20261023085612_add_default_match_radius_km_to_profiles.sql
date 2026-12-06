/*
# Add default_match_radius_km to profiles

1. Changes
- Add `default_match_radius_km` (integer, default 10) column to `profiles`.
  Stores the user's preferred discovery radius for classic matches (Discover tab),
  independent of the per-alert radius used for flash broadcasts.
  Range: 1-30 km. The slider in onboarding lets the user pick this value.

2. Security
- No new tables. No policy changes. Existing RLS on profiles is unchanged.
*/

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS default_match_radius_km integer NOT NULL DEFAULT 10;
