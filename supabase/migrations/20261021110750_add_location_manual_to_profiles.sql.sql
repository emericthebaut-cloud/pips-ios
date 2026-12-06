/*
# Add location_manual flag to profiles

## Changes
1. New column on `profiles`:
   - `location_manual` (boolean, default false) — when true, the app's
     automatic GPS refresh on launch will NOT overwrite the user's stored
     latitude/longitude. This lets a user who manually moved their marker
     on the onboarding map keep their chosen location until they explicitly
     recenter.

## Notes
- No RLS changes — existing profile read/update policies already cover
  the new column.
- The frontend sets this flag to `true` when the user drags/clicks the
  map marker, and to `false` when they press "Recentrer" (re-center to GPS).
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_manual boolean NOT NULL DEFAULT false;
