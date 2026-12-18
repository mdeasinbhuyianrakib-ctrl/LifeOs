import type { Lang } from './i18n';
import { supabase } from './supabase';

// The AI call always goes through the secure backend (Supabase Edge Function "ai-chat").
// No AI key ever lives inside the app. Until that function exists, this returns ok:false.
export async function askAssistant(message: string, lang: Lang): Promise<{ ok: boolean; reply?: string }> {
  if (!supabase) return { ok: false };
  try {
    const { data, error } = await supabase.functions.invoke('ai-chat', { body: { message, lang } });
    if (error || !data || typeof data.reply !== 'string') return { ok: false };
    return { ok: true, reply: data.reply };
  } catch {
    return { ok: false };
  }
}
