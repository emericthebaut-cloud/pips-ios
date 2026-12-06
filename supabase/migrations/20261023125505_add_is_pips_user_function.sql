/*
# Add email-lookup function for contacts

## Purpose
The contacts page needs to verify that an email address belongs to a
registered Pips user before saving it. Emails live in auth.users which
the frontend cannot query directly. This SECURITY DEFINER function
checks auth.users and returns the user's UUID if found, NULL otherwise.

1. New Functions
- `is_pips_user(p_email text)` → returns uuid (the auth.users id) or NULL
  - SECURITY DEFINER so it can read auth.users
  - Only callable by authenticated users
  - Does NOT reveal any other user data beyond whether the email exists

2. Security
- REVOKE EXECUTE from PUBLIC and anon
- GRANT EXECUTE to authenticated only
*/

CREATE OR REPLACE FUNCTION is_pips_user(p_email text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM auth.users WHERE lower(email) = lower(p_email) LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION is_pips_user(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_pips_user(text) TO authenticated;
