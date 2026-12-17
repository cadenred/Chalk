# Creide: setup and run

This is the full app: live streamed lessons (voice + board in sync), circuits, web images with a pointer, tap or circle anything to ask about it, push-to-talk questions, Simpler, recaps, breaks, resume, a shared searchable library, phone login, free lessons, and MoMo credit packs.

## 1. What keys do you need?

Short answer: **4 accounts to run everything, and only 1 of them (Anthropic) to get real lessons.** You do **not** need Gemini.

| Service | Needed? | What it does in Creide | Env var |
|---|---|---|---|
| **Anthropic (Claude)** | **Yes**, it's the brain | Writes every lesson step, places shapes and circuits, answers your push-to-talk questions, Simpler, "how did that come up?", and finds the parts on web images (vision) | `ANTHROPIC_API_KEY` |
| **Supabase** | Yes for the real app | Database, phone login, credits, library search, narration audio storage | URL + publishable (already filled in) + `SUPABASE_SECRET_KEY` |
| **Google Cloud** | Strongly recommended | Text-to-Speech (the teacher's voice, word-timed to the drawing) and Speech-to-Text (your push-to-talk) | `GOOGLE_CLOUD_API_KEY` |
| **Paystack** | Only for selling packs | MTN MoMo, Telecel Cash, AirtelTigo Money charges + webhook | `PAYSTACK_SECRET_KEY` |
| SMS provider (e.g. Twilio) | Only for real phone logins | Sends the login code. You paste its keys into Supabase, not into Creide | (none in Creide) |
| Gemini | **Optional** | Only makes library search match by meaning ("why does a battery die" finds "how cells discharge"). Without it, search still works by words and typos | `GEMINI_API_KEY` |

**About Gemini, plainly:** Claude is the only "brain". Google Cloud is only the voice and ears. A Gemini key is optional and only used for search embeddings (free tier at Google AI Studio covers it). Swapping cheap Q&A to Gemini Flash isn't worth it: Q&A already runs on Claude Haiku 5.5 at $0.10 / $0.50 per million tokens, which is in the same price range, and keeping one brain means the answers know exactly what was drawn and said.

### What runs if a key is missing

- No Supabase secret key: **local mode**. No login, no credits, no payments, lessons saved in `.chalk-data/` on your machine. Good for trying it. Not for Vercel.
- No Google key: the browser's built-in voice narrates (still synced word by word, sounds worse), and push-to-talk uses the browser's speech recognition where available, otherwise a text box.
- No Anthropic key: only the built-in Thevenin lesson plays. Set `CHALK_FAKE_AI=1` to try live lessons with a canned "Ohm's law" lesson.
- No Paystack key: the Credits page shows packs but paying returns an error.

## 2. Rough costs (estimates, check the pricing pages)

- **Claude**: lessons use Sonnet 5.5 ($2 in / $10 out per million tokens), quick stuff uses Haiku 5.5. A 6 step lesson is roughly $0.15 to $0.35 including image part-finding. Once made, a lesson is in the library and replays cost nothing.
- **Google TTS**: Neural2 voices are about $16 per million characters after a monthly free allowance. A lesson is roughly 4,000 to 6,000 characters, so about $0.07 to $0.10. Cached audio is reused on replays.
- **Google STT**: about $0.016 to $0.024 per minute of speech after 60 free minutes a month. Questions are short.
- **Supabase**: free tier is fine to start. Audio storage grows with lessons (roughly 3 to 6 MB per lesson).
- **Paystack Ghana**: about 1.95% per local transaction.
- **SMS**: Twilio texts to Ghana are not cheap, check their Ghana price page. Use test numbers while building.

**Pedantic but important:** at roughly $0.25 to $0.45 per brand new lesson, the placeholder pack "5 lessons for GH₵10" (GH₵2 each) is likely **below cost** for fresh lessons. It works out only if many lessons are served from the library. Set real prices once you've seen a week of usage in the Anthropic console. Prices live in `lib/server/env.ts` (`PACKS`) and the SQL `credit_payment` function trusts whatever amount Paystack confirms, so change both the label and amount together.

## 3. Get the keys

### Anthropic
1. Go to console.anthropic.com, sign up, add billing (a small prepaid amount is fine).
2. Settings > API Keys > Create key. Copy it into `ANTHROPIC_API_KEY`.
3. Set a monthly spend limit under Settings > Limits so a bug can't run up a bill.

### Supabase (your project is already created)
1. Dashboard > Project Settings > API Keys > **Secret keys** > copy the `sb_secret_...` key into `SUPABASE_SECRET_KEY`. **Never** put it in a `NEXT_PUBLIC_` variable, never commit it.
2. Apply the database: Dashboard > SQL Editor > New query > paste all of `supabase/migrations/0001_chalk.sql` > Run. (Or with the Supabase CLI: `supabase link --project-ref ueubpapteaezfryvakku` then `supabase db push`.) It creates the tables, row level security, credit functions, search, and the `lesson-audio` storage bucket.
3. Phone login: Authentication > Sign In / Providers > **Phone** > enable. Pick an SMS provider (Twilio is the easiest: create a Twilio account, get Account SID, Auth Token and a Messaging Service SID, paste them there).
4. While testing, add **test phone numbers** in the same Phone settings (e.g. `233200000000` with code `123456`). They log in without sending a real SMS or paying Twilio.
5. Authentication > URL Configuration: set Site URL to your live domain once deployed.

### Google Cloud (voice)
1. console.cloud.google.com > create a project > enable billing.
2. APIs & Services > Library > enable **Cloud Text-to-Speech API** and **Cloud Speech-to-Text API**.
3. APIs & Services > Credentials > Create credentials > API key. Click it > **API restrictions** > restrict to those two APIs. Copy into `GOOGLE_CLOUD_API_KEY`.
4. Optional: change the voice with `GOOGLE_TTS_VOICE` (default `en-GB-Neural2-B`). The voice must support SSML marks; Neural2 and WaveNet voices do.

### Gemini (optional)
aistudio.google.com > Get API key > copy into `GEMINI_API_KEY`. That's it.

### Paystack
1. dashboard.paystack.com, register your business for Ghana. Mobile money needs to be enabled on your account (it is for most Ghana businesses; if charges fail with "channel not active", ask Paystack support).
2. Settings > API Keys & Webhooks > copy the **test** secret key `sk_test_...` into `PAYSTACK_SECRET_KEY`.
3. Same page > **Webhook URL**: `https://YOUR-DOMAIN/api/pay/webhook`. The webhook needs a public URL, so it works after deploying (or use a tunnel like ngrok locally). Credits are only ever added after Creide verifies the transaction with Paystack and checks the signature, and each payment can only credit once.
4. Switch to `sk_live_...` when you go live.

## 4. Run it locally

You need Node.js 20.9 or newer (22 recommended).

```bash
unzip chalk.zip && cd chalk
npm install
cp .env.example .env.local     # then fill in the keys
npm run dev                     # http://localhost:3000
```

Other commands:
- `npm run build && npm start`: production build (uses webpack because the offline/PWA plugin needs it).
- `npm test`: circuit solver tests.
- `npm run typecheck`
- Try without keys: put `CHALK_FAKE_AI=1` in `.env.local`.

Microphone note: browsers only allow the mic on `https` or `localhost`. Testing on your phone over your Wi‑Fi IP won't get mic access; deploy or use a tunnel.

## 5. Deploy to Vercel

1. Put the folder in a GitHub repo (`.env.local` is git-ignored, keep it that way).
2. vercel.com > Add New Project > import the repo. Framework: Next.js. Build command is taken from `package.json`.
3. Settings > Environment Variables: add every variable from your `.env.local`. Set `NEXT_PUBLIC_SITE_URL` to the Vercel URL or your domain.
4. Deploy. Then set the Paystack webhook URL and the Supabase Site URL to that domain.
5. Lesson steps can take up to a few minutes to generate on slow days; the step route asks for 300s. That works with Vercel's default Fluid compute on every plan. If you turned Fluid off, the Hobby limit is lower and long steps may be cut (the app retries, but turn Fluid on).

Pedantic: don't deploy in local mode (no Supabase secret). Vercel's disk is temporary, so local-mode lessons would vanish.

## 6. How it fits together (short)

- `app/`: pages (home, player `/l/[id]`, library, credits, account, login) and API routes under `app/api/`. Every key is used only on the server.
- `lib/server/generate.ts` + `prompts.ts`: Claude writes the outline and step 1 first (the ~5s head start), then each next step while the current one plays. Output streams as lines, so drawing starts before the step is finished.
- `lib/board/`: the SVG board engine. Every element has a stable id, which is how taps and circles map to what was said about them.
- `lib/circuit/`: netlist parser, a real DC circuit solver (Claude calls it so the numbers on the board are right), and auto-layout with elkjs.
- `lib/server/images.ts`: Wikimedia Commons first, Openverse second, then Claude vision finds the parts for the pointer. Credits are shown on the image.
- `lib/player/`: plays steps against the audio clock (Google TTS word marks), handles pause, questions, Simpler, recaps, breaks.
- `supabase/migrations/0001_chalk.sql`: everything database side.

## 7. What I tested, and what I couldn't

Tested here: type check clean, production build passes, circuit solver tests pass (3/3), circuit layouts render correctly, and a full browser run on a phone-sized and a desktop screen with no console errors: home, a live streamed lesson end to end (canned AI), outline sheet, the Thevenin lesson including circuit and image steps, Simpler, library, credits, account, menu.

**Not tested, because I had no keys or network access to them:**
- Real Claude lesson generation and Q&A (prompts and streaming are written to the current API, but the first real run may need prompt tweaks; tell me what looks off).
- Google TTS voice and STT.
- Wikimedia/Openverse image fetching and the vision part-finding.
- Supabase full mode: the migration, phone OTP login, row level security, credits, audio uploads.
- Paystack charges, OTP step and webhook.
- Gemini embeddings.

Suggested first run order: Anthropic key only (local mode) > add Google key > add Supabase secret + run migration + test phone number > Paystack test key and a GH₵ test charge after deploying.
