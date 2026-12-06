/*
# Flash alerts with accept/decline responses

1. Tables
- flash_alerts: a VIP player broadcasts a game request
- flash_responses: other players accept or decline the alert

2. Security
- Any authenticated user can read flash_alerts and flash_responses
- Only authenticated users can create flash_alerts (VIP check is app-side)
- Users can only create their own flash_responses
- Users can only update their own flash_responses
*/

CREATE TABLE IF NOT EXISTS flash_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text NOT NULL,
  venue text NOT NULL,
  game_time text NOT NULL,
  players_needed int NOT NULL DEFAULT 3 CHECK (players_needed >= 3),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE flash_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "flash_alerts_read" ON flash_alerts;
CREATE POLICY "flash_alerts_read"
ON flash_alerts FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "flash_alerts_insert_own" ON flash_alerts;
CREATE POLICY "flash_alerts_insert_own"
ON flash_alerts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = creator_id);

DROP POLICY IF EXISTS "flash_alerts_delete_own" ON flash_alerts;
CREATE POLICY "flash_alerts_delete_own"
ON flash_alerts FOR DELETE
TO authenticated
USING (auth.uid() = creator_id);

CREATE TABLE IF NOT EXISTS flash_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flash_alert_id uuid NOT NULL REFERENCES flash_alerts(id) ON DELETE CASCADE,
  responder_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (flash_alert_id, responder_id)
);

ALTER TABLE flash_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "flash_responses_read" ON flash_responses;
CREATE POLICY "flash_responses_read"
ON flash_responses FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "flash_responses_insert_own" ON flash_responses;
CREATE POLICY "flash_responses_insert_own"
ON flash_responses FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = responder_id);

DROP POLICY IF EXISTS "flash_responses_update_own" ON flash_responses;
CREATE POLICY "flash_responses_update_own"
ON flash_responses FOR UPDATE
TO authenticated
USING (auth.uid() = responder_id)
WITH CHECK (auth.uid() = responder_id);
