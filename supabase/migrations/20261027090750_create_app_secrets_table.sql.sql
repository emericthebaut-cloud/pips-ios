-- Store the push webhook secret in a locked-down table the trigger can read.
CREATE TABLE IF NOT EXISTS app_secrets (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO app_secrets (key, value)
VALUES ('push_webhook_secret', 'pips-push-webhook-2026-secure')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- No grants: only SECURITY DEFINER functions (which run as owner) can read this.
REVOKE ALL ON app_secrets FROM anon, authenticated;