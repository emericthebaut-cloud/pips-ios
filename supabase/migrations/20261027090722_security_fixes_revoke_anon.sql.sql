-- Security fixes before App Store submission:
-- Revoke EXECUTE from anon on SECURITY DEFINER functions that require auth,
-- and from authenticated on the trigger function (not directly callable).

REVOKE EXECUTE ON FUNCTION create_chouette_group(uuid, uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION create_flash_alert(text, text, text, integer, text, integer, boolean, boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION create_flash_alert(text, text, text, integer, text, integer, boolean, boolean, timestamptz) FROM anon;
REVOKE EXECUTE ON FUNCTION create_tournament_bracket(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION lookup_pips_user(text) FROM anon;

-- notify_message_recipients is a trigger function — never callable directly
REVOKE EXECUTE ON FUNCTION notify_message_recipients() FROM anon, authenticated;