/*
# Remove broadcast_flash_alert function

1. Changes
- Drop the `broadcast_flash_alert` SECURITY DEFINER function
- This function was callable by any authenticated user via the Supabase REST API
  (via `.rpc('broadcast_flash_alert', ...)`), bypassing the app's UI entirely.
- The app no longer uses this function — inserts go through standard client-side
  `.from('flash_alerts').insert(...)` with RLS policies enforcing ownership.
- Removing it closes a backdoor where alerts could be created without going
  through the app's broadcast modal flow.

2. Security
- Eliminates a SECURITY DEFINER function that could create flash alerts and
  match rows for every other user in a single API call, without any UI gate
  or confirmation step.
*/

DROP FUNCTION IF EXISTS public.broadcast_flash_alert(p_message text, p_venue text, p_game_time text, p_players_needed integer, p_game_type text);
