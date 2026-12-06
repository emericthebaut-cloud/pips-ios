import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { importPKCS8, SignJWT } from "npm:jose@5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const stripNewlines = (val: string) => val.replace(/[\r\n]+/g, "").trim();

function decodeBase64Utf8(b64: string | null): string | null {
  if (!b64) return null;
  try {
    const normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const url = new URL(req.url);
    const userId = url.searchParams.get("user_id");
    const title = (decodeBase64Utf8(url.searchParams.get("title_b64")) ?? url.searchParams.get("title") ?? "Pips").replace(/[\r\n]+/g, " ");
    const body = (decodeBase64Utf8(url.searchParams.get("body_b64")) ?? url.searchParams.get("body") ?? "").replace(/[\r\n]+/g, " ");
    const secret = url.searchParams.get("secret");
    const type = (url.searchParams.get("type") ?? "message").replace(/[\r\n]+/g, " ");
    const isSandbox = url.searchParams.get("sandbox") === "true";

    if (!userId || !body) {
      return new Response(
        JSON.stringify({ error: "Missing user_id or body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const expectedSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? "pips-push-webhook-2026-secure";
    if (secret !== expectedSecret) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const prefColumnByType: Record<string, string> = {
      match_request: "notify_likes",
      flash_alert: "notify_flash_alerts",
      flash_response: "notify_flash_responses",
      message: "notify_messages",
    };

    const prefCol = prefColumnByType[type];
    if (prefCol) {
      const { data: prefRow, error: prefError } = await adminClient
        .from("profiles")
        .select(prefCol)
        .eq("id", userId)
        .maybeSingle();

      if (!prefError && prefRow && (prefRow as Record<string, unknown>)[prefCol] === false) {
        return new Response(
          JSON.stringify({ sent: 0, skipped: true, reason: `${prefCol}_disabled` }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    const { data: tokens, error: tokenError } = await adminClient
      .from("device_tokens")
      .select("token, platform, is_sandbox")
      .eq("user_id", userId);

    if (tokenError || !tokens || tokens.length === 0) {
      return new Response(
        JSON.stringify({ sent: 0, reason: "no_tokens" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apnsKeyId = stripNewlines(Deno.env.get("APNS_KEY_ID") ?? "");
    const apnsTeamId = stripNewlines(Deno.env.get("APNS_TEAM_ID") ?? "");
    const apnsPrivateKeyRaw = Deno.env.get("APNS_PRIVATE_KEY") ?? Deno.env.get("APNS_KEY_P8") ?? "";
    const apnsBundleId = stripNewlines(Deno.env.get("APNS_BUNDLE_ID") ?? "com.pips.backgammon");

    if (!apnsKeyId || !apnsTeamId || !apnsPrivateKeyRaw) {
      return new Response(
        JSON.stringify({
          error: "APNs not configured",
          reason: "Missing APNS_KEY_ID, APNS_TEAM_ID, or APNS_PRIVATE_KEY.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const rawJwt = await createApnsJwt(apnsTeamId, apnsKeyId, apnsPrivateKeyRaw);
    const providerToken = rawJwt.replace(/[^A-Za-z0-9\-_.]/g, "");
    const apnsHost = isSandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
    let sent = 0;
    let lastBadge = 1;
    let lastHost = apnsHost;
    const errors: unknown[] = [];

    for (const { token, platform, is_sandbox } of tokens as Array<{ token: string; platform: string; is_sandbox?: boolean }>) {
      const tokenHost = (isSandbox || Boolean(is_sandbox))
        ? "https://api.sandbox.push.apple.com"
        : "https://api.push.apple.com";
      lastHost = tokenHost;
      if (platform !== "ios") continue;
      const cleanToken = String(token).replace(/[^A-Fa-f0-9]/g, "");

      const { data: nextBadge, error: rpcError } = await adminClient.rpc("increment_device_badge", {
        p_token: cleanToken,
      });
      if (rpcError) console.error("[Push] increment_device_badge error:", rpcError);
      const badgeCount = typeof nextBadge === "number" && nextBadge > 0 ? nextBadge : 1;
      lastBadge = badgeCount;

      try {
        const payload = JSON.stringify({
          aps: {
            alert: { title, body },
            sound: "default",
            badge: badgeCount,
            "thread-id": `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          },
          type,
        });

        const headers = new Headers({
          "Content-Type": "application/json",
          "apns-push-type": "alert",
          "apns-priority": "10",
          "apns-topic": apnsBundleId,
          "authorization": `bearer ${providerToken}`,
        });

        const apnsResponse = await fetch(`${tokenHost}/3/device/${cleanToken}`, {
          method: "POST",
          headers,
          body: payload,
        });

        if (apnsResponse.ok) {
          sent++;
        } else {
          const errText = await apnsResponse.text();
          errors.push({ status: apnsResponse.status, reason: errText });
          if (apnsResponse.status === 410) {
            await adminClient.from("device_tokens").delete().eq("token", token);
          }
        }
      } catch (e) {
        errors.push({
          message: e instanceof Error ? e.message : String(e),
          stack: e instanceof Error ? e.stack : undefined,
        });
      }
    }

    return new Response(
      JSON.stringify({ sent, badge: lastBadge, host: lastHost, errors }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

function normalizePem(raw: string): string {
  const unescaped = raw.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
  const base64Body = unescaped
    .replace(/-----BEGIN (EC )?PRIVATE KEY-----/g, "")
    .replace(/-----END (EC )?PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  const wrapped = base64Body.match(/.{1,64}/g)?.join("\n") ?? base64Body;
  return `-----BEGIN PRIVATE KEY-----\n${wrapped}\n-----END PRIVATE KEY-----`;
}

async function createApnsJwt(teamId: string, keyId: string, privateKeyRaw: string): Promise<string> {
  const pem = normalizePem(privateKeyRaw);
  const privateKey = await importPKCS8(pem, "ES256");
  const now = Math.floor(Date.now() / 1000);

  return await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setIssuedAt(now)
    .sign(privateKey);
}
