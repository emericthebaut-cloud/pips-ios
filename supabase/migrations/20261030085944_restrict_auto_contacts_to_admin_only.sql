/*
# Restrict auto-add-contacts to admin only

## Purpose
Previously, every new user was added to every other user's contacts and
"Pips groupe". Now this should only happen for the admin user
(emericthebaut@gmail.com). When a new user signs up, their email is
added only to the admin's contact list and the admin's "Pips groupe" group.

1. Modified Functions
- `auto_add_new_user_to_contacts()` — rewritten to only target the admin:
    a) Finds the admin user by email (emericthebaut@gmail.com).
    b) Ensures the admin has a "Pips groupe" group (creates if missing).
    c) Inserts a contact (owner = admin, email = new user's email) if not
       already present.
    d) Adds that contact to the admin's "Pips groupe" group.
  No longer creates contacts/groups for the new user or other users.

2. Security
- Same SECURITY DEFINER, REVOKE EXECUTE from PUBLIC and anon.
*/

CREATE OR REPLACE FUNCTION public.auto_add_new_user_to_contacts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_id uuid;
  admin_group_id uuid;
  new_email text;
  contact_id uuid;
BEGIN
  new_email := lower(NEW.email);

  -- Find the admin user
  SELECT id INTO admin_id FROM auth.users WHERE lower(email) = 'emericthebaut@gmail.com' LIMIT 1;
  IF admin_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Ensure admin has a "Pips groupe" group
  INSERT INTO contact_groups (owner_id, title)
  VALUES (admin_id, 'Pips groupe')
  ON CONFLICT DO NOTHING
  RETURNING id INTO admin_group_id;

  IF admin_group_id IS NULL THEN
    SELECT id INTO admin_group_id
    FROM contact_groups
    WHERE owner_id = admin_id AND title = 'Pips groupe'
    LIMIT 1;
  END IF;

  -- Add new user's email to admin's contacts
  INSERT INTO contacts (owner_id, email, name)
  VALUES (admin_id, new_email, '')
  ON CONFLICT (owner_id, email) DO NOTHING
  RETURNING id INTO contact_id;

  IF contact_id IS NULL THEN
    SELECT id INTO contact_id
    FROM contacts
    WHERE owner_id = admin_id AND email = new_email
    LIMIT 1;
  END IF;

  -- Add the contact to admin's "Pips groupe"
  IF contact_id IS NOT NULL AND admin_group_id IS NOT NULL THEN
    INSERT INTO contact_group_members (group_id, contact_id)
    VALUES (admin_group_id, contact_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_add_new_user_to_contacts() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_auto_add_user_contacts ON auth.users;
CREATE TRIGGER trg_auto_add_user_contacts
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.auto_add_new_user_to_contacts();
