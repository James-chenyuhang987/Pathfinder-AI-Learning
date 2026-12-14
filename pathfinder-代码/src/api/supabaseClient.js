import { createClient } from "@supabase/supabase-js";
import { initializeAuthRedirect } from "@/lib/auth-redirect";
import { createAuthFetch } from "@/lib/auth-fetch";
import { isSupabaseConfigured } from "@/lib/auth-config";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const supabaseConfigurationError = isSupabaseConfigured(supabaseUrl, supabaseAnonKey)
  ? null
  : "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the project's URL and public key.";

export const supabase = createClient(
  supabaseConfigurationError ? "https://configuration-required.supabase.co" : supabaseUrl,
  supabaseConfigurationError ? "configuration-required" : supabaseAnonKey,
  {
    global: { fetch: createAuthFetch() },
    auth: {
      flowType: "pkce",
      experimental: { appendPkceFlowIdToRedirects: true },
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
    },
  },
);

// Complete the callback once before loading profiles or mounting the login form.
export const authRedirectReady = supabaseConfigurationError
  ? Promise.resolve()
  : initializeAuthRedirect(supabase.auth);
