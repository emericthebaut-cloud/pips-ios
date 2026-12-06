/*
# Create device_tokens table for push notifications

## Purpose
Stores each user's APNs (Apple Push Notification service) device token so the
send-push-notification edge function can deliver push notifications when the
app is in the background or closed.

## New Tables
- `device_tokens`
  - `id` (uuid, primary key)
  - `user_id` (uuid, references auth.users, ON DELETE CASCADE — when a user is deleted their tokens are cleaned up)
  - `token` (text, the APNs device token)
  - `platform` (text, 'ios' or 'android')
  - `created_at` (timestamptz, defaults to now())
  - `updated_at` (timestamptz, defaults to now())
  - Unique constraint on (user_id, token) so re-registering the same device
    doesn't create duplicates.

## Security
- RLS enabled on `device_tokens`.
- GRANT SELECT, INSERT, DELETE to `authenticated` (users manage only their own tokens).
- GRANT SELECT, DELETE to `service_role` (edge function cleans up stale tokens).
- 3 policies: SELECT, INSERT, DELETE — all scoped to `auth.uid() = user_id`.
  No UPDATE policy needed (tokens are replaced, not edited).
*/