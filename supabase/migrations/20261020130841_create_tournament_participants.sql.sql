/*
# Tournament invite system: email lookup + participant list

## Purpose
In "tournoi" game type, the organizer should first build a list of players
by entering email addresses of people who have the Pips app. The system
validates each email against registered users (auth.users) and shows which
ones are found. The saved list becomes the tournament's participant roster.

## New Tables
- `tournament_participants`: stores the email-based participant list per
  flash alert (tournament).
  - id (uuid PK)
  - flash_alert_id (FK to flash_alerts, ON DELETE CASCADE)
  - email (text, not null)
  - user_id (uuid, FK auth.users, nullable — set if the email matches a
    registered Pips user, NULL if no account found)
  - added_at (timestamptz)

## New Functions (SECURITY DEFINER)
- `lookup_pips_user(p_email text)`:
    Given an email address, returns the profile row (id, name, photo, skill)
    if a registered user with that email exists, or NULL if not found.
    Only the alert creator / organizer calls this — it joins auth.users
    (which the anon/authenticated roles cannot read) with profiles.

## Security
- RLS on tournament_participants: only the alert creator can SELECT, INSERT,
  and DELETE rows for their tournament.
- The lookup function is SECURITY DEFINER so it can read auth.users.email;
  it is granted to authenticated only.
*/

CREATE TABLE IF NOT EXISTS tournament_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flash_alert_id uuid NOT NULL REFERENCES flash_alerts(id) ON DELETE CASCADE,
  email text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  added_at timestamptz DEFAULT now()
);

ALTER TABLE tournament_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_tournament_participants" ON tournament_participants;
CREATE POLICY "select_tournament_participants"
ON tournament_participants FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_participants.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "insert_tournament_participants" ON tournament_participants;
CREATE POLICY "insert_tournament_participants"
ON tournament_participants FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_participants.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "delete_tournament_participants" ON tournament_participants;
CREATE POLICY "delete_tournament_participants"
ON tournament_participants FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM flash_alerts fa
    WHERE fa.id = tournament_participants.flash_alert_id
      AND fa.creator_id = auth.uid()
  )
);

-- Add tournament_participants to the realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'tournament_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE tournament_participants;
  END IF;
END $$;


-- ── lookup_pips_user ────────────────────────────────────────────────────────
-- Returns profile info for a given email, or NULL if no registered user found.

CREATE OR REPLACE FUNCTION lookup_pips_user(p_email text)
RETURNS TABLE (
  user_id uuid,
  name text,
  photo text,
  skill text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT p.id, p.name, p.photo, p.skill
  FROM auth.users au
  JOIN profiles p ON p.id = au.id
  WHERE LOWER(au.email) = LOWER(TRIM(p_email));
END;
$$;

GRANT EXECUTE ON FUNCTION lookup_pips_user(text) TO authenticated;