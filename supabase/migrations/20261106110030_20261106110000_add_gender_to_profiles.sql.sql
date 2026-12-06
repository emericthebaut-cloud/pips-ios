/*
# Add gender column to profiles

Allows users to specify whether they are male or female.
Nullable so existing profiles are not affected.
*/

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS gender text;
