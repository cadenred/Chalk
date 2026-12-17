import 'server-only';
import { z } from 'zod';
import { fail, readJson } from './http';
import { STUDY_IDS } from '../study';

/* Every request body is checked here before a route uses it: right types, sane lengths, nothing extra trusted. */

// Trim, drop control characters (keep new lines and tabs), cap length.
const text = (max: number) => z.string().transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max));
const stepIdx = z.coerce.number().int().min(0).max(40);

export const LessonBody = z.object({ query: text(4500), solve: z.boolean().optional() });
export const SnapBody = z.object({ image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).max(3_000_000) });
export const IntentBody = z.object({ query: text(300) });
export const AskBody = z.object({
  question: text(400),
  step: stepIdx,
  said: z.array(text(400)).max(40).optional().default([]).transform((a) => a.slice(-8)),
  board: z.array(z.unknown()).max(200).optional().default([]),
});
export const ExplainBody = z.object({
  step: stepIdx,
  ref: text(120),
  label: text(80).optional(),
  mentions: z.array(text(400)).max(40).optional().default([]).transform((a) => a.filter(Boolean).slice(-6)),
});
export const SimplerBody = z.object({ step: stepIdx });
export const ProgressBody = z.object({
  id: z.string().regex(/^[A-Za-z0-9-]{1,80}$/),
  title: text(120).optional().default(''),
  step: z.number().int().min(0).max(80).nullable().optional().default(null),
  frac: z.number().min(0).max(1).optional(),
});
export const TtsBody = z.object({
  text: text(600),
  marks: z.array(z.coerce.number().int().min(0).max(199)).max(40).optional().default([]),
});
export const ChargeBody = z.object({ plan: text(40), provider: text(20), phone: text(20) });
export const OtpBody = z.object({ reference: z.string().regex(/^chalk_[a-f0-9]{20}$/), otp: z.string().regex(/^\d{3,10}$/) });
export const OnboardBody = z.object({ study: z.enum(STUDY_IDS).nullable().optional() });
export const DeleteBody = z.object({ confirm: z.literal('DELETE') });
export const RegisterBody = z.object({ phone: text(30), password: z.string().min(6).max(72) });

/** Parse the JSON body with a schema. Returns the data, or a 400 Response with a plain message. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T, msg = 'That request looked wrong. Refresh and try again.'): Promise<z.output<T> | Response> {
  const raw = await readJson(req);
  const r = schema.safeParse(raw ?? {});
  return r.success ? r.data : fail(400, msg, 'bad_input');
}
