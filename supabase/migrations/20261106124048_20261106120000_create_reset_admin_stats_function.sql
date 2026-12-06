/*
# Create reset_admin_stats function

1. New Functions
- `reset_admin_stats()` — SECURITY DEFINER function that resets ALL statistics tracked
  in the admin dashboard back to zero:
  - Resets `admin_counters` (flash_alerts_total, flash_alerts_today) to 0
  - Truncates `matches`, `messages`, `group_conversations`, `group_conversation_participants`,
    `flash_alerts`, `flash_responses`, `tournament_brackets`, `tournament_matches`,
    `tournament_participants`, `dismissed_broadcasts` tables
  - Keeps `profiles`, `contacts`, `contact_groups`, `admin_broadcasts`, `device_tokens`,
    `app_secrets` intact (user accounts and contacts are not stats)
  - Only callable by the admin user (emericthebaut@gmail.com)
2. Security
- SECURITY DEFINER so it can truncate tables regardless of RLS.
- REVOKE EXECUTE from PUBLIC and anon; GRANT EXECUTE to authenticated only.
- Admin email check enforced inside the function body.
*/

CREATE OR REPLACE FUNCTION public.reset_admin_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_email text;
BEGIN
  -- Verify caller is the admin
  admin_email := auth.jwt() ->> 'email';
  IF admin_email IS NULL THEN
    admin_email := (
      SELECT email FROM auth.users WHERE id = auth.uid()
    );
  END IF;

  IF admin_email <> 'emericthebaut@gmail.com' THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  -- Reset persistent flash alert counter
  UPDATE admin_counters
  SET
    flash_alerts_total = 0,
    flash_alerts_today = 0,
    flash_alerts_today_date = NULL
  WHERE id = 1;

  -- Truncate stats-related tables (cascade handles FK dependencies)
  TRUNCATE
    tournament_matches,
    tournament_brackets,
    tournament_participants,
    flash_responses,
    flash_alerts,
    group_conversation_participants,
    group_conversations,
    messages,
    matches,
    dismissed_broadcasts
  RESTART IDENTITY CASCADE;

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_admin_stats() TO authenticated;
