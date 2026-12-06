/*
# Create profiles, matches, and messages tables for real chat

1. New Tables
- `profiles` — stores each user's backgammon profile (name, age, neighborhood, skill, equipment, style, photo, VIP status). One row per auth user.
- `matches` — stores a match between two users (user1_id, user2_id). A match enables a conversation between them.
- `messages` — stores individual chat messages. Each message belongs to a match and has a sender_id.

2. Security
- RLS enabled on all three tables.
- `profiles`: authenticated users can read all profiles (to discover players), and update only their own.
- `matches`: authenticated users can read matches they are part of, and insert matches they are part of.
- `messages`: authenticated users can read messages for matches they are part of, and insert messages where they are the sender.

3. Important Notes
- `profiles.id` is linked to `auth.users.id` so each user has exactly one profile.
- `matches` uses a CHECK constraint to prevent self-matches.
- `messages` uses `match_id` foreign key to `matches`.
- `user_id` columns default to `auth.uid()` so inserts from the client work without passing the owner.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  age text NOT NULL DEFAULT '',
  neighborhood text NOT NULL DEFAULT '',
  photo text NOT NULL DEFAULT '',
  skill text NOT NULL DEFAULT 'Beginner',
  equipment text NOT NULL DEFAULT 'needs_board',
  style text NOT NULL DEFAULT 'casual',
  is_vip boolean NOT NULL DEFAULT false,
  bio text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_read_all" ON profiles;
CREATE POLICY "profiles_read_all"
ON profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON profiles;
CREATE POLICY "profiles_insert_own"
ON profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

CREATE TABLE IF NOT EXISTS matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user1_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  user2_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT no_self_match CHECK (user1_id <> user2_id)
);

ALTER TABLE matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "matches_read_own" ON matches;
CREATE POLICY "matches_read_own"
ON matches FOR SELECT
TO authenticated
USING (auth.uid() = user1_id OR auth.uid() = user2_id);

DROP POLICY IF EXISTS "matches_insert_own" ON matches;
CREATE POLICY "matches_insert_own"
ON matches FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user1_id OR auth.uid() = user2_id);

DROP POLICY IF EXISTS "matches_delete_own" ON matches;
CREATE POLICY "matches_delete_own"
ON matches FOR DELETE
TO authenticated
USING (auth.uid() = user1_id OR auth.uid() = user2_id);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_read_own" ON messages;
CREATE POLICY "messages_read_own"
ON messages FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.id = messages.match_id
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
);

DROP POLICY IF EXISTS "messages_insert_own" ON messages;
CREATE POLICY "messages_insert_own"
ON messages FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM matches
    WHERE matches.id = messages.match_id
    AND (matches.user1_id = auth.uid() OR matches.user2_id = auth.uid())
  )
  AND auth.uid() = sender_id
);

CREATE INDEX IF NOT EXISTS idx_matches_user1 ON matches(user1_id);
CREATE INDEX IF NOT EXISTS idx_matches_user2 ON matches(user2_id);
CREATE INDEX IF NOT EXISTS idx_messages_match_id ON messages(match_id, created_at);
