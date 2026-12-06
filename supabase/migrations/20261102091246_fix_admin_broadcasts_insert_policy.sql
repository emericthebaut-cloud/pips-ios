/*
# Fix admin_broadcasts INSERT policy

The original INSERT policy queried auth.users to check the admin email.
The authenticated role does not have SELECT on the auth schema, so the
EXISTS subquery always returned false and inserts silently failed.

Replace with auth.jwt() ->> 'email' which reads the email directly from
the JWT without a table lookup.
*/

DROP POLICY IF EXISTS "insert_admin_only_broadcasts" ON admin_broadcasts;

CREATE POLICY "insert_admin_only_broadcasts"
ON admin_broadcasts FOR INSERT
TO authenticated
WITH CHECK (auth.jwt() ->> 'email' = 'emericthebaut@gmail.com');
