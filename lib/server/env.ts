import 'server-only';
import type { ClientConfig } from '../types';
import { emailList } from '../email';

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
  // Owner Google accounts (comma-separated emails): unlimited, like OWNER_PHONES, and can open Admin.
  // Case, spaces, quotes and Gmail dots don't matter (see lib/email.ts).
  ownerEmails: emailList(e('OWNER_EMAILS')),
  // Free new lessons per day (refill at midnight UTC = Ghana time; unused ones don't carry over).
  // Accounts on the same phone share one allowance. CHALK_SIGNUP_FREE is the old name, still read.
  freePerDay: Math.max(0, parseInt(e('CHALK_FREE_PER_DAY') || e('CHALK_SIGNUP_FREE') || '2', 10) || 0),
  // How many new devices one network (IP) can sign up per day before they share one allowance.
  signupsPerIpDay: parseInt(e('CHALK_SIGNUPS_PER_IP_DAY') || '3', 10),
  // Help sheet's WhatsApp contact. Server only: the number never reaches the page.
  // Any format works: 0509298802, +233 50 929 8802, 00233509298802 -> 233509298802
  whatsappNumber: e('WHATSAPP_NUMBER').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '233'),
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

export interface Plan { id: string; kind: 'pass' | 'pack'; name: string; ghs: number; days?: number; lessons?: number; recommended?: boolean }

/**
 * Prices, all from env so they change without code (edit in Vercel, then redeploy):
 *  CHALK_PASSES      "Name:days:cedis" list, shown in this order. Default "Semester Pass:120:179,Month Pass:30:59,Week Pass:7:25".
 *  CHALK_RECOMMENDED name of the pass to raise and pre-select. Default "Month Pass".
 *  CHALK_STARTER     "lessons:cedis" for the small one-off pack. Default "5:10". Empty "0" hides it.
 *  CHALK_FAIR_USE_DAY hidden cap on new lessons per day for pass holders. Default 10.
 */
export const PLANS: Plan[] = (() => {
  const plans: Plan[] = [];
  const raw = e('CHALK_PASSES') || 'Semester Pass:120:179,Month Pass:30:59,Week Pass:7:25';
  raw.split(',').forEach((x, i) => {
    const [name, d, g] = x.split(':').map((y) => y.trim());
    const days = Number(d), ghs = Number(g);
    if (name && Number.isInteger(days) && days > 0 && days <= 400 && ghs > 0 && ghs <= 10000) plans.push({ id: `pass${i}`, kind: 'pass', name: name.slice(0, 40), days, ghs });
  });
  const rec = (e('CHALK_RECOMMENDED') || 'Month Pass').toLowerCase();
  const hit = plans.find((p) => p.name.toLowerCase() === rec) || plans[Math.floor(plans.length / 2)];
  if (hit) hit.recommended = true;
  const [l, g] = (e('CHALK_STARTER') || '5:10').split(':').map((y) => Number(y.trim()));
  if (Number.isInteger(l) && l > 0 && g > 0 && g <= 10000) plans.push({ id: 'starter', kind: 'pack', name: 'Starter', lessons: l, ghs: g });
  return plans;
})();

export const fairUseDay = Math.max(1, parseInt(e('CHALK_FAIR_USE_DAY') || '10', 10) || 10);

export function clientConfig(): ClientConfig {
  return {
    mode,
    tts: !!env.googleKey,
    stt: !!env.googleKey,
    ai: aiOn,
    payments: mode === 'full' && !!env.paystackSecret,
    supabaseUrl: mode === 'full' ? env.supabaseUrl : undefined,
    supabaseKey: mode === 'full' ? env.supabaseKey : undefined,
    plans: PLANS,
    help: !!env.whatsappNumber,
    // Free new lessons per day (the field kept its old name).
    signupFree: env.freePerDay,
    paystackPublicKey: env.paystackPublic || undefined,
  };
}
