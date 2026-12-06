/*
# Create contact groups tables

## Purpose
Users can create named groups of their saved contacts (e.g. "Club du jeudi",
"Tournoi équipe"). This lets them organize their Pips contacts into custom
groupings with any title they choose.

1. New Tables
- `contact_groups`
  - `id` (uuid, primary key)
  - `owner_id` (uuid, references auth.users, the user who created the group)
  - `title` (text, the group name chosen by the user)
  - `created_at` (timestamptz, default now())

- `contact_group_members`
  - `id` (uuid, primary key)
  - `group_id` (uuid, references contact_groups, cascade delete)
  - `contact_id` (uuid, references contacts, cascade delete)
  - `created_at` (timestamptz, default now())
  - Unique constraint on (group_id, contact_id) to prevent duplicate memberships

2. Security
- Enable RLS on both tables.
- Grant CRUD to `authenticated` only.
- Owner-scoped: users can only manage groups they own.
- Members are scoped through the parent group ownership.
*/

CREATE TABLE IF NOT EXISTS contact_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE contact_groups ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON contact_groups TO authenticated;

DROP POLICY IF EXISTS "select_own_contact_groups" ON contact_groups;
CREATE POLICY "select_own_contact_groups" ON contact_groups FOR SELECT
  TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "insert_own_contact_groups" ON contact_groups;
CREATE POLICY "insert_own_contact_groups" ON contact_groups FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "update_own_contact_groups" ON contact_groups;
CREATE POLICY "update_own_contact_groups" ON contact_groups FOR UPDATE
  TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "delete_own_contact_groups" ON contact_groups;
CREATE POLICY "delete_own_contact_groups" ON contact_groups FOR DELETE
  TO authenticated USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_contact_groups_owner_id ON contact_groups(owner_id);

CREATE TABLE IF NOT EXISTS contact_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES contact_groups(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (group_id, contact_id)
);

ALTER TABLE contact_group_members ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON contact_group_members TO authenticated;

DROP POLICY IF EXISTS "select_own_contact_group_members" ON contact_group_members;
CREATE POLICY "select_own_contact_group_members" ON contact_group_members FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM contact_groups WHERE contact_groups.id = contact_group_members.group_id AND contact_groups.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "insert_own_contact_group_members" ON contact_group_members;
CREATE POLICY "insert_own_contact_group_members" ON contact_group_members FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM contact_groups WHERE contact_groups.id = contact_group_members.group_id AND contact_groups.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "delete_own_contact_group_members" ON contact_group_members;
CREATE POLICY "delete_own_contact_group_members" ON contact_group_members FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM contact_groups WHERE contact_groups.id = contact_group_members.group_id AND contact_groups.owner_id = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_contact_group_members_group_id ON contact_group_members(group_id);
