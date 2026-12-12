import 'server-only';
import type { ClientConfig } from '../types';

const e = (k: string) => (process.env[k] || '').trim();

export const env = {
  supabaseUrl: e('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseKey: e('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  supabaseSecret: e('SUPABASE_SECRET_KEY'),
  anthropicKey: e('ANTHROPIC_API_KEY'),
  lessonModel: e('CHALK_LESSON_MODEL') || 'claude-sonnet-5-5',
  quickModel: e('CHALK_QUICK_MODEL') || 'claude-haiku-5-5',
  lessonEffort: (e('CHALK_LESSON_EFFORT') || 'low') as 'low' | 'medium' | 'high',
  googleKey: e('GOOGLE_CLOUD_API_KEY'),
  ttsVoice: e('GOOGLE_TTS_VOICE') || 'en-GB-Neural2-B',
  ttsLang: e('GOOGLE_TTS_LANGUAGE') || 'en-GB',
  sttLang: e('GOOGLE_STT_LANGUAGE') || 'en-US',
  geminiKey: e('GEMINI_API_KEY'),
  geminiModel: e('CHALK_GEMINI_MODEL') || 'gemini-3.8-flash',
  paystackSecret: e('PAYSTACK_SECRET_KEY'),
  // Owner numbers never hit a limit. Comma-separated, any format (0509..., +233509...).
  ownerPhones: e('OWNER_PHONES').split(',').map((s) => s.replace(/\D/g, '').replace(/^0/, '233')).filter(Boolean),
  // If set, an owner number can only be registered with this password (stops someone else claiming it first).
  ownerPassword: e('OWNER_PASSWORD'),
  // Owner Google accounts (comma-separated emails): unlimited, like OWNER_PHONES.
  ownerEmails: e('OWNER_EMAILS').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean),
  // Free lessons a new account gets, and how many new accounts one network (IP) can claim them for per day.
  signupFree: parseInt(e('CHALK_SIGNUP_FREE') || '2', 10),
  signupsPerIpDay: parseInt(e('CHALK_SIGNUPS_PER_IP_DAY') || '3', 10),
  // Help sheet's WhatsApp contact. Server only: the number never reaches the page.
  whatsappNumber: e('WHATSAPP_NUMBER').replace(/\D/g, '').replace(/^0/, '233'),
  // Paystack public key (pk_...). Safe in the browser; the MoMo flow itself only needs the secret key.
  paystackPublic: e('NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY'),
  siteUrl: e('NEXT_PUBLIC_SITE_URL') || 'http://localhost:3000',
  fakeAi: e('CHALK_FAKE_AI') === '1',
  freeLessons: parseInt(e('CHALK_FREE_LESSONS') || '2', 10),
  asksPerLesson: parseInt(e('CHALK_ASKS_PER_LESSON') || '10', 10),
  wikimediaUA: e('WIKIMEDIA_USER_AGENT') || 'ChalkLessons/0.1 (https://github.com/; set WIKIMEDIA_USER_AGENT)',
};

/** "full" needs Supabase with a secret key. Anything less runs in local mode (file store, no auth, no credits). */
export const mode: 'full' | 'local' = env.supabaseUrl && env.supabaseKey && env.supabaseSecret ? 'full' : 'local';
/** Which brain writes lessons. CHALK_AI=claude|gemini; if unset, Claude when its key is set, else Gemini when its key is set. */
export const provider: 'claude' | 'gemini' = (() => {
  const p = e('CHALK_AI').toLowerCase();
  if (p === 'gemini' || p === 'claude') return p;
  return !env.anthropicKey && env.geminiKey ? 'gemini' : 'claude';
})();
export const aiOn = env.fakeAi || (provider === 'gemini' ? !!env.geminiKey : !!env.anthropicKey);

/**
 * Credit packs, from CHALK_PACKS as "credits:cedis" pairs, e.g. "5:10,15:25,40:60".
 * Change prices in Vercel's env settings and redeploy; no code change. The biggest pack gets "Best value".
 */
export const PACKS: { credits: number; ghs: number; badge?: string }[] = (() => {
  const raw = e('CHALK_PACKS') || '5:10,15:25,40:60';
  const list = raw.split(',').map((p) => p.split(':').map((x) => Number(x.trim())))
    .filter(([c, g]) => Number.isInteger(c) && c > 0 && g > 0 && g <= 10000)
    .map(([credits, ghs]) => ({ credits, ghs } as { credits: number; ghs: number; badge?: string }));
  const packs = list.length ? list : [{ credits: 5, ghs: 10 }, { credits: 15, ghs: 25 }, { credits: 40, ghs: 60 }];
  if (packs.length > 1) packs[packs.length - 1].badge = 'Best value';
  return packs;
})();

export function clientConfig(): ClientConfig {
  return {
    mode,
    tts: !!env.googleKey,
    stt: !!env.googleKey,
    ai: aiOn,
    payments: mode === 'full' && !!env.paystackSecret,
    supabaseUrl: mode === 'full' ? env.supabaseUrl : undefined,
    supabaseKey: mode === 'full' ? env.supabaseKey : undefined,
    packs: PACKS,
    help: !!env.whatsappNumber,
    paystackPublicKey: env.paystackPublic || undefined,
  };
}
