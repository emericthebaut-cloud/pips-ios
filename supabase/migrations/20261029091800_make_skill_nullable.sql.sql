/*
# Make skill column nullable on profiles

1. Modified Tables
- `profiles`: `skill` column changed from NOT NULL DEFAULT 'Beginner' to nullable with no default.
  This allows users to skip the skill level selection during onboarding. When no level is chosen,
  skill is stored as NULL instead of defaulting to 'Beginner'.
2. Security
- No changes to RLS or grants.
*/

ALTER TABLE profiles ALTER COLUMN skill DROP NOT NULL;
ALTER TABLE profiles ALTER COLUMN skill DROP DEFAULT;
