// ─────────────────────────────────────────────────────────────
// Supabase সংযোগ: নিচের দুটি জায়গায় আপনার Project URL আর anon key বসান।
// খালি রাখলে অ্যাপ "লোকাল মোডে" চলবে (লগইন ছাড়া, ডেটা শুধু এই ফোনে)।
// (anon key গোপন নয়; কিন্তু service_role key কখনো এখানে দেবেন না)
// ─────────────────────────────────────────────────────────────
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

export const isCloudConfigured = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;
