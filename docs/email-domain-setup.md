# Resend Shared-Domain & Webhook Setup

**PROJECT B.E.S.T Event Hub** sends transactional emails through **Resend** using Resend's default shared sender domain (`onboarding@resend.dev`)—no custom DNS records or subdomains are required (`context/source-spec.md`).

---

## 1. Environment Variables (Local, Vercel, and Convex)

| Variable | Where Required | Purpose |
|---|---|---|
| `RESEND_API_KEY` | `.env.local`, Vercel (`Production`/`Preview`), Convex (`dev`/`prod`) | Server-side Resend API key used inside `convex/email.ts` Node actions |
| `RESEND_WEBHOOK_SECRET` | `.env.local`, Vercel (`Production`/`Preview`), Convex (`dev`/`prod`) | Svix signing secret (`whsec_...`) used to verify `POST /api/email` and Convex webhook ingestion |
| `RESEND_FROM_EMAIL` *(optional)* | Vercel / Convex | Sender identity (defaults to `"PROJECT B.E.S.T <onboarding@resend.dev>"`) |
| `SITE_URL` | Vercel / Convex | Public origin used when building password-reset links (`https://proect-best.vercel.app/sign-in?reset=...`) |

> **Shared-Domain Sandbox Rule:** When sending from `onboarding@resend.dev` without a verified custom domain, Resend restricts test deliveries to the verified Resend account owner's email address. Suppression blocks (`email_suppressions`) and invalid-address checks execute **before** calling Resend.

---

## 2. Resend Webhook Configuration

In **Resend → Webhooks → Add Webhook**:
- **Endpoint URL:** `https://proect-best.vercel.app/api/email`
- **Subscribed Events:**
  - `email.sent`
  - `email.delivered`
  - `email.delivery_delayed`
  - `email.bounced`
  - `email.complained`

### Security & Idempotency Guarantees
1. `src/app/api/email/route.ts` reads the raw payload (`await request.text()`) and verifies `svix-id`, `svix-timestamp`, and `svix-signature` via `resend.webhooks.verify(...)`.
2. `convex/email.ts:ingestResendWebhook` re-verifies the Svix signature inside Convex before invoking `internalMutation` `emailMutations:recordResendWebhookEvent`, preventing forged webhook writes against Convex directly.
3. Every delivery is deduplicated by `svix-id` in `email_events`. `email.bounced` and `email.complained` automatically add/reactivate rows in `email_suppressions`.
