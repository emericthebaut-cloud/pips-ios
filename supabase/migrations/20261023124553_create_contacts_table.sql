/*
# Create contacts table for saving email addresses

## Purpose
Users can save email addresses of people they know who have the Pips app.
This creates a personal address book accessible from the Discover page.

1. New Tables
- `contacts`
  - `id` (uuid, primary key)
  - `owner_id` (uuid, references auth.users, the user who saved this contact)
  - `email` (text, the saved email address)
  - `name` (text, optional display name for the contact)
  - `created_at` (timestamptz, default now())

2. Security
- Enable RLS on `contacts`.
- Grant CRUD to `authenticated` only.
- Owner-scoped: each authenticated user can only access their own contacts.
- Unique constraint on (owner_id, email) to prevent duplicates.
*/

CREATE TABLE IF NOT EXISTS contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now(),
  UNIQUE (owner_id, email)
);

ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON contacts TO authenticated;

DROP POLICY IF EXISTS "select_own_contacts" ON contacts;
CREATE POLICY "select_own_contacts" ON contacts FOR SELECT
  TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "insert_own_contacts" ON contacts;
CREATE POLICY "insert_own_contacts" ON contacts FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "update_own_contacts" ON contacts;
CREATE POLICY "update_own_contacts" ON contacts FOR UPDATE
  TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "delete_own_contacts" ON contacts;
CREATE POLICY "delete_own_contacts" ON contacts FOR DELETE
  TO authenticated USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_contacts_owner_id ON contacts(owner_id);
