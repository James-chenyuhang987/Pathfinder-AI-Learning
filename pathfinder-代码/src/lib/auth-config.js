export function isSupabaseConfigured(url, key) {
  if (!url || !key || key === "your_supabase_publishable_or_anon_key") return false;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol)
      && parsed.hostname !== "your-project-ref.supabase.co"
      && !parsed.username && !parsed.password && !parsed.hash && !parsed.search;
  } catch {
    return false;
  }
}
