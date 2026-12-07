import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/^["']+|["']+$/g, "");
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim().replace(/^["']+|["']+$/g, "");

let client: SupabaseClient | null = null;

try {
  if (supabaseUrl && supabaseAnonKey) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: !Capacitor.isNativePlatform(),
        flowType: 'pkce',
      },
    });
  }
} catch {
  client = null;
}

export const supabase = client;

