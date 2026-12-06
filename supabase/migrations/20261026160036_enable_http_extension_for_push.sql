/*
# Enable http extension for push notification trigger

## Purpose
The `http` extension provides `http_get()` which the push notification trigger
uses to call the send-push-notification edge function when a new message is
inserted. Without this extension, the trigger function would fail.

## Changes
- CREATE EXTENSION IF NOT EXISTS http (schema: extensions)
- Also create a helper `urlencode(text)` function for URL-encoding notification
  text in the trigger.
*/

CREATE EXTENSION IF NOT EXISTS http;

CREATE OR REPLACE FUNCTION urlencode(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT string_agg(
    CASE
      WHEN chr(code) ~ '[a-zA-Z0-9._~-]' THEN chr(code)
      ELSE '%' || lpad(to_hex(code), 2, '0')
    END,
    ''
  )
  FROM unnest(string_to_array(input, NULL)) WITH ORDINALITY AS chars(ch, idx)
  CROSS JOIN LATERAL (SELECT ascii(ch) AS code) c
$$;