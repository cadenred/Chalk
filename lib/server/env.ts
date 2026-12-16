import 'server-only';
import type { ClientConfig } from '../types';
import { emailList } from '../email';
import { friendlyPass, passKind } from '../passnames';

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
  // Old setting: networks no longer limit free lessons. Still passed to the SQL call (ignored there).
  signupsPerIpDay: parseInt(e('CHALK_SIGNUPS_PER_IP_DAY') || '3', 10),
  // Admin only: flag a network (IP) when this many new phones sign up from it within a day. Never limits anyone.
  networkFlag: Math.max(2, parseInt(e('CHALK_NETWORK_FLAG') || '10', 10) || 10),
  // Help sheet's WhatsApp contact. Server only: the number never reaches the page.
  // Any format works: 0509298802, +233 50 929 8802, 00233509298802 -> 233509298802
  whatsappNumber: e('WHATSAPP_NUMBER').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '233'),
  // Paystack public key (pk_...). Safe in the browser; the MoMo flow itself only needs the secret key.
  paystackPublic: e('NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY'),
  siteUrl: e('NEXT_PUBLIC_SITE_URL') || 'http://localhost:3000',
  fakeAi: e('CHALK_FAKE_AI') === '1',
  freeLessons: parseInt(e('CHALK_FREE_LESSONS') || '2', 10),
  asksPerLesson: parseInt(e('CHALK_ASKS_PER_LESSON') || '10', 10),
  // Guest mode: anyone can try one new lesson per phone per day without signing in.
  guestOn: e('CHALK_GUEST') !== '0',
  // Most guest lessons one network (IP) can start per day. Mobile carriers (CGNAT) and campus Wi-Fi put many strangers on one IP, so this is a bot-level ceiling only.
  guestPerIpDay: Math.max(1, parseInt(e('CHALK_GUEST_PER_IP_DAY') || '300', 10) || 300),
  // Daily spend (USD, estimated from tokens) on the backup AI for guest lessons when the main AI is busy.
  guestBackupUsdDay: Math.max(0, parseFloat(e('CHALK_GUEST_BACKUP_USD_DAY') || '2') || 0),
  // Cloudflare Turnstile site key (public). Its secret key goes in Supabase, which checks the token.
  turnstileSiteKey: e('NEXT_PUBLIC_TURNSTILE_SITE_KEY') || e('TURNSTILE_SITE_KEY'),
  // Library lessons with at least this many thumbs down (and more downs than ups) are hidden until the owner restores them.
  hideDowns: Math.max(1, parseInt(e('CHALK_HIDE_DOWNS') || '3', 10) || 3),
  wikimediaUA: e('WIKIMEDIA_USER_AGENT') || 'ChalkLessons/0.1 (https://github.com/; set WIKIMEDIA_USER_AGENT)',
};

/** "full" needs Supabase with a secret key. Anything less runs in local mode (file store, no auth, no credits). */
export const mode: 'full' | 'local' = env.supabaseUrl && env.supabaseKey && env.supabaseSecret ? 'full' : 'local';
/** Which brain writes lessons. CHALK_AI=claude|gemini; if unset, Gemini when its key is set, else Claude. */
export const provider: 'claude' | 'gemini' = (() => {
  const p = e('CHALK_AI').toLowerCase();
  if (p === 'gemini' || p === 'claude') return p;
  return env.geminiKey ? 'gemini' : 'claude';
})();
/** Backup brain for pass holders and the owner when Gemini is out of quota or down: Claude, if its key is set. */
export const backupModel = e('CHALK_BACKUP_MODEL') || 'claude-haiku-5-5';
export const backupOn = provider === 'gemini' && !!env.anthropicKey && !env.fakeAi;
export const aiOn = env.fakeAi || (provider === 'gemini' ? !!env.geminiKey : !!env.anthropicKey);

export interface Plan { id: string; kind: 'pass' | 'pack'; name: string; label?: string; ghs: number; days?: number; lessons?: number; recommended?: boolean }

/**
 * Prices, all from env so they change without code (edit in Vercel, then redeploy):
 *  CHALK_PASSES      "Name:days:cedis" list, shown in this order. Default "Wise:90:149,Sharp:30:59,Keen:7:25,Curious:1:12". A 1-day pass lasts 24 hours from payment.
 *  CHALK_RECOMMENDED name of the pass to raise and pre-select. Default "Sharp".
 *  CHALK_STARTER     "lessons:cedis" for an optional one-off pack, e.g. "5:10". Default off ("0").
 *  CHALK_FAIR_USE_DAY most new lessons per day on a pass, shown on every pass card and in the copy. Default 10.
 */
export const PLANS: Plan[] = (() => {
  const plans: Plan[] = [];
  const raw = e('CHALK_PASSES') || 'Wise:90:149,Sharp:30:59,Keen:7:25,Curious:1:12';
  raw.split(',').forEach((x, i) => {
    const [name, d, g] = x.split(':').map((y) => y.trim());
    const days = Number(d), ghs = Number(g);
    if (name && Number.isInteger(days) && days > 0 && days <= 400 && ghs > 0 && ghs <= 10000) plans.push({ id: `pass${i}`, kind: 'pass', name: passKind(days).name, label: passKind(days).label, days, ghs });
  });
  const rec = friendlyPass(e('CHALK_RECOMMENDED') || 'Sharp').toLowerCase();
  const hit = plans.find((p) => p.name.toLowerCase() === rec) || plans[Math.floor(plans.length / 2)];
  if (hit) hit.recommended = true;
  const [l, g] = (e('CHALK_STARTER') || '0').split(':').map((y) => Number(y.trim()));
  if (Number.isInteger(l) && l > 0 && g > 0 && g <= 10000) plans.push({ id: 'starter', kind: 'pack', name: 'Starter', lessons: l, ghs: g });
  return plans;
})();

export const fairUseDay = Math.max(1, parseInt(e('CHALK_FAIR_USE_DAY') || '10', 10) || 10);

export function clientConfig(): ClientConfig {
  return {
    build: process.env.VERCEL_GIT_COMMIT_SHA || '',
    mode,
    tts: !!env.googleKey,
    stt: !!env.googleKey,
    ai: aiOn,
    payments: mode === 'full' && !!env.paystackSecret,
    supabaseUrl: mode === 'full' ? env.supabaseUrl : undefined,
    supabaseKey: mode === 'full' ? env.supabaseKey : undefined,
    plans: PLANS,
    help: !!env.whatsappNumber,
    fairUseDay,
    asksPerLesson: env.asksPerLesson,
    // Free new lessons per day (the field kept its old name).
    signupFree: env.freePerDay,
    paystackPublicKey: env.paystackPublic || undefined,
    guest: mode === 'full' && aiOn && env.guestOn,
    turnstileKey: mode === 'full' && env.turnstileSiteKey ? env.turnstileSiteKey : undefined,
  };
}
