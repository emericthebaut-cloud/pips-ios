import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { image } = await req.json();
    if (!image || typeof image !== "string") {
      return new Response(
        JSON.stringify({ approved: false, reason: "No image provided" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: secretRow, error: secretError } = await adminClient
      .from("app_secrets")
      .select("value")
      .eq("key", "google_cloud_vision_api_key")
      .maybeSingle();

    const apiKey = (!secretError && secretRow?.value) ? secretRow.value : Deno.env.get("GOOGLE_CLOUD_VISION_API_KEY");

    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Moderation service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const base64 = image.includes(",") ? image.split(",")[1] : image;

    const visionRes = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requests: [
            {
              image: { content: base64 },
              features: [{ type: "SAFE_SEARCH_DETECTION", maxResults: 1 }],
            },
          ],
        }),
      },
    );

    if (!visionRes.ok) {
      const errText = await visionRes.text();
      return new Response(
        JSON.stringify({ error: `Vision API error: ${errText}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const visionData = await visionRes.json();
    const annotations = visionData?.responses?.[0]?.safeSearchAnnotation;

    if (!annotations) {
      return new Response(
        JSON.stringify({ approved: false, reason: "Image violates community guidelines" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { adult, violence, racy } = annotations;

    const isVeryLikely = (v: string) => v === "VERY_LIKELY";
    const isLikelyOrWorse = (v: string) => v === "LIKELY" || v === "VERY_LIKELY";

    if (isLikelyOrWorse(adult) || isLikelyOrWorse(violence) || isVeryLikely(racy)) {
      return new Response(
        JSON.stringify({ approved: false, reason: "Image violates community guidelines" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ approved: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

