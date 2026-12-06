/*
# Fix reset_admin_stats — remove non-existent tournament_brackets table reference

1. Modified Functions
- `reset_admin_stats()` — removed `tournament_brackets` from the TRUNCATE list
  because that table does not exist in the database. The actual tournament tables
  are `tournament_matches` and `tournament_participants`. This was causing the
  entire reset function to fail with a "relation does not exist" error.
2. Security
- No changes: same SECURITY DEFINER, same admin email check, same grants.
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
