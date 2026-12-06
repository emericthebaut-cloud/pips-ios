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
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const userId = user.id;

    // Delete all user data across all tables before removing the auth account.
    // Using admin client (service role) which bypasses RLS.

    // 1. User-created content
    await adminClient.from("messages").delete().eq("sender_id", userId);
    await adminClient.from("flash_alerts").delete().eq("creator_id", userId);
    await adminClient.from("flash_responses").delete().eq("responder_id", userId);
    await adminClient.from("device_tokens").delete().eq("user_id", userId);
    await adminClient.from("dismissed_broadcasts").delete().eq("user_id", userId);
    await adminClient.from("group_conversation_participants").delete().eq("user_id", userId);
    await adminClient.from("tournament_participants").delete().eq("user_id", userId);

    // 2. Contacts and groups
    await adminClient.from("contacts").delete().eq("owner_id", userId);
    await adminClient.from("contact_groups").delete().eq("owner_id", userId);

    // 3. Matches where user is either player
    await adminClient.from("matches").delete().eq("user1_id", userId);
    await adminClient.from("matches").delete().eq("user2_id", userId);

    // 4. Reports and blocks (both as reporter/blocker and reported/blocked)
    await adminClient.from("user_reports").delete().eq("reporter_id", userId);
    await adminClient.from("user_reports").delete().eq("reported_user_id", userId);
    await adminClient.from("user_blocks").delete().eq("blocker_id", userId);
    await adminClient.from("user_blocks").delete().eq("blocked_id", userId);

    // 5. Admin broadcasts sent by this user (if admin)
    await adminClient.from("admin_broadcasts").delete().eq("sender_id", userId);

    // 6. Profile (must be last — other tables may reference it)
    await adminClient.from("profiles").delete().eq("id", userId);

    // 7. Finally, delete the auth user account
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      return new Response(
        JSON.stringify({ error: deleteError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

