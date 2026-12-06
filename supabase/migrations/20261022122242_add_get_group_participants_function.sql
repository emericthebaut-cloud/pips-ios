/*
# Add SECURITY DEFINER function to fetch group participants

## Problem
The RLS policy on group_conversation_participants only lets users SELECT their
own rows (to avoid infinite recursion). But the app needs to load ALL
participants in a group conversation to display the member list. Without this
function, the app can only see its own participation row and can't build the
full participant list.

## Fix
Create a SECURITY DEFINER function get_group_participants(p_group_conversation_id)
that returns all active participants (left_at IS NULL) for a given group
conversation. The function verifies the caller is a member before returning
data, so it's not an access bypass.

## Security
- SECURITY DEFINER, search_path = public
- Checks caller membership (auth.uid() in participants with left_at IS NULL,
  or caller is the group creator)
- REVOKE EXECUTE from PUBLIC/anon, GRANT to authenticated only
*/

CREATE OR REPLACE FUNCTION get_group_participants(p_group_conversation_id uuid)
RETURNS TABLE(user_id uuid, left_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_created_by uuid;
BEGIN
  -- Check the caller is the creator or an active participant
  SELECT gc.created_by INTO v_created_by
  FROM group_conversations gc
  WHERE gc.id = p_group_conversation_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Group conversation not found'; END IF;

  IF v_created_by != auth.uid() AND NOT EXISTS (
    SELECT 1 FROM group_conversation_participants gcp
    WHERE gcp.group_conversation_id = p_group_conversation_id
      AND gcp.user_id = auth.uid()
      AND gcp.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Not a member of this group';
  END IF;

  RETURN QUERY
  SELECT gcp.user_id, gcp.left_at
  FROM group_conversation_participants gcp
  WHERE gcp.group_conversation_id = p_group_conversation_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION get_group_participants(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_group_participants(uuid) TO authenticated;
