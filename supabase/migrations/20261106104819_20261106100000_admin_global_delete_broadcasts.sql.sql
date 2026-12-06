/*
# Allow admin to globally delete broadcasts

1. Re-grant DELETE on admin_broadcasts to authenticated
   - Previously revoked when switching to per-user dismissal only.
   - Now re-granted so the admin can permanently delete a broadcast for everyone.

2. Admin-only DELETE policy
   - Only the admin (emericthebaut@gmail.com) can delete rows from admin_broadcasts.
   - Uses auth.jwt() ->> 'email' for the admin check (same pattern as INSERT policy).
   - Regular players cannot delete from admin_broadcasts — they use dismissed_broadcasts
     for per-user dismissal.

3. Note
   - The admin_delete_broadcasts policy uses USING (not WITH CHECK) since DELETE
     policies only need USING.
*/

GRANT DELETE ON admin_broadcasts TO authenticated;

DROP POLICY IF EXISTS "admin_delete_broadcasts" ON admin_broadcasts;
CREATE POLICY "admin_delete_broadcasts"
ON admin_broadcasts FOR DELETE
TO authenticated
USING ((auth.jwt() ->> 'email') = 'emericthebaut@gmail.com');
