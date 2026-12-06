/*
# Auto-add new users to everyone's contacts and "Pips groupe"

## Purpose
When a new user signs up, their email is automatically:
1. Added as a contact in every existing user's contact list.
2. Added to every existing user's "Pips groupe" group (created if missing).
3. The new user also gets a "Pips groupe" group with all existing users as contacts.

This makes the contact book and "Pips groupe" stay in sync automatically as
the community grows, without anyone having to manually add emails.

1. New Functions
- `auto_add_new_user_to_contacts()` — SECURITY DEFINER trigger function that
  fires AFTER INSERT on auth.users. For the new user:
    a) Creates a "Pips groupe" contact_group owned by the new user.
    b) For every other existing user:
       - Inserts a contact (owner = existing user, email = new user's email)
         if not already present.
       - Ensures that existing user has a "Pips groupe" group (creates if missing).
       - Adds the new contact to that existing user's "Pips groupe" group.
       - Inserts a contact (owner = new user, email = existing user's email)
         and adds it to the new user's "Pips groupe" group.
  All inserts are ON CONFLICT DO NOTHING to stay idempotent.

2. New Triggers
- `trg_auto_add_user_contacts` — AFTER INSERT ON auth.users, calls
  auto_add_new_user_to_contacts() FOR EACH ROW.

3. Security
- The trigger function is SECURITY DEFINER so it can insert into contacts,
  contact_groups, and contact_group_members on behalf of each owner
  (bypassing RLS). This is necessary because the trigger runs in the
  context of the signing-up user, who cannot write to other users' rows.
- REVOKE EXECUTE from PUBLIC and anon on the trigger function.
- No new grants needed: the function is only called by the trigger.
*/

CREATE OR REPLACE FUNCTION public.auto_add_new_user_to_contacts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_email text;
  new_id uuid;
  existing_user RECORD;
  new_contact_id uuid;
  existing_contact_id uuid;
  new_user_group_id uuid;
  existing_group_id uuid;
BEGIN
  new_id := NEW.id;
  new_email := lower(NEW.email);

  -- Create "Pips groupe" for the new user (if not exists)
  INSERT INTO contact_groups (owner_id, title)
  VALUES (new_id, 'Pips groupe')
  ON CONFLICT DO NOTHING
  RETURNING id INTO new_user_group_id;

  -- If INSERT didn't return an id (group already existed), fetch it
  IF new_user_group_id IS NULL THEN
    SELECT id INTO new_user_group_id
    FROM contact_groups
    WHERE owner_id = new_id AND title = 'Pips groupe'
    LIMIT 1;
  END IF;

  -- Loop over every other existing user
  FOR existing_user IN
    SELECT id, lower(email) AS email FROM auth.users WHERE id <> new_id
  LOOP
    -- 1) Add new user's email to existing user's contacts
    INSERT INTO contacts (owner_id, email, name)
    VALUES (existing_user.id, new_email, '')
    ON CONFLICT (owner_id, email) DO NOTHING
    RETURNING id INTO existing_contact_id;

    -- If contact already existed, fetch its id
    IF existing_contact_id IS NULL THEN
      SELECT id INTO existing_contact_id
      FROM contacts
      WHERE owner_id = existing_user.id AND email = new_email
      LIMIT 1;
    END IF;

    -- 2) Ensure existing user has a "Pips groupe" group
    INSERT INTO contact_groups (owner_id, title)
    VALUES (existing_user.id, 'Pips groupe')
    ON CONFLICT DO NOTHING
    RETURNING id INTO existing_group_id;

    IF existing_group_id IS NULL THEN
      SELECT id INTO existing_group_id
      FROM contact_groups
      WHERE owner_id = existing_user.id AND title = 'Pips groupe'
      LIMIT 1;
    END IF;

    -- 3) Add the new contact to existing user's "Pips groupe"
    IF existing_contact_id IS NOT NULL AND existing_group_id IS NOT NULL THEN
      INSERT INTO contact_group_members (group_id, contact_id)
      VALUES (existing_group_id, existing_contact_id)
      ON CONFLICT DO NOTHING;
    END IF;

    -- 4) Add existing user's email to the NEW user's contacts
    INSERT INTO contacts (owner_id, email, name)
    VALUES (new_id, existing_user.email, '')
    ON CONFLICT (owner_id, email) DO NOTHING
    RETURNING id INTO new_contact_id;

    IF new_contact_id IS NULL THEN
      SELECT id INTO new_contact_id
      FROM contacts
      WHERE owner_id = new_id AND email = existing_user.email
      LIMIT 1;
    END IF;

    -- 5) Add that contact to the new user's "Pips groupe"
    IF new_contact_id IS NOT NULL AND new_user_group_id IS NOT NULL THEN
      INSERT INTO contact_group_members (group_id, contact_id)
      VALUES (new_user_group_id, new_contact_id)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_add_new_user_to_contacts() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_auto_add_user_contacts ON auth.users;
CREATE TRIGGER trg_auto_add_user_contacts
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.auto_add_new_user_to_contacts();
