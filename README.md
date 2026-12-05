# Penzi

A Kenyan dating app on Cloudflare Workers — static frontend, JSON API, D1 database, R2 storage.

```
penzi/
├── public/            # SPA (index.html, styles.css, app.js) — no build step
├── src/
│   ├── index.js       # Worker entry: /api/* → API, everything else → static assets
│   ├── api.js         # All routes
│   ├── payments.js    # Instasend + M-Pesa adapters, webhook fulfilment
│   └── lib.js         # Auth, sessions, cookies, helpers
├── schema.sql         # Tables + demo profiles + config
└── wrangler.jsonc
```

## 1. Setup

```bash
npm install

# Create the database, then paste the printed database_id into wrangler.jsonc
npm run db:create

# Create the photo bucket
npm run r2:create

# Load the schema (tables, demo profiles, config)
npm run db:init:local     # for `wrangler dev`
npm run db:init           # for production
```

Set your app URL in `wrangler.jsonc` (`APP_URL`) — it is used to build the email
verification link.

## 2. Run locally

```bash
npm run dev
# http://localhost:8787
```

Sign up, then watch the terminal: the verification email is logged there with a
clickable link, because no email provider is wired up yet.

## 3. Deploy

```bash
npm run deploy
```

Then enable the `workers.dev` route in the dashboard if it is not already on:
**Workers & Pages → penzi → Settings → Domains & Routes**.

## 4. What you still need to wire up

### Email verification
`sendEmail()` in `src/lib.js` currently logs the message. Replace its body with
Resend, MailChannels, or a Cloudflare Email Worker. Until then, signup works but
nobody receives a link.

### Payments (Instasend)

The checkout UI, the phone-number field, the `payments` table, and the webhook
fulfilment are all built. `src/payments.js` holds the provider adapter.

```bash
wrangler secret put INSTASEND_API_KEY
wrangler secret put INSTASEND_API_URL        # the full charge endpoint from Instasend's docs
wrangler secret put INSTASEND_STATUS_URL     # the transaction-status endpoint
wrangler secret put INSTASEND_CALLBACK_URL   # https://<your-domain>/api/payments/webhook
wrangler secret put PAYMENT_WEBHOOK_SECRET   # any long random string
```

Optional, if Instasend uses a channel/paybill id:

```bash
wrangler secret put INSTASEND_CHANNEL_ID
```

**One thing to check:** the request body in `instasend()` is the common Kenyan
collection shape (`amount`, `currency`, `phone`, `reference`, `callback_url`).
Match the field names to Instasend's actual API — that is the only edit needed.

When Instasend calls back, `POST /api/payments/webhook` verifies
`x-webhook-secret`, then `fulfilPayment()` marks the payment paid and extends
`premium_until` or `boost_until`. It is idempotent — a repeat callback is a no-op.

### Polling fallback

Webhooks get missed. Three layers make sure a paid customer still gets access:

1. **Cron sweep** — `wrangler.jsonc` runs `*/2 * * * *` (every 2 minutes).
   `pollPendingPayments()` picks up pending payments, skips any checked in the
   last 60 seconds, and settles them via `INSTASEND_STATUS_URL`.
2. **On-demand check** — `GET /api/payments/:id` settles that one payment
   immediately. The checkout screen calls it every 3 seconds for a minute after
   the customer pays, so access unlocks without a page reload.
3. **Expiry** — anything still pending after 2 days is marked `failed`.

`settlePayment()` is shared by all three paths and is idempotent, so a webhook
and a poll landing at the same moment cannot double-extend a subscription.

Plan limits worth knowing: the Free plan allows 5 Cron Triggers per account, so
the 2-minute schedule is fine. The real constraint is **50 subrequests per
invocation** and **10 ms CPU** on Free — each poll is one subrequest, which is why
the sweep is capped at 20 payments per run. Raise `limit` in
`pollPendingPayments()` only after moving to Paid.

To switch providers, change one config row:

```sql
UPDATE config SET value = 'mpesa' WHERE key = 'payment_provider';
```

### Photos
User photos upload to R2 under `photos/{userId}/…` and are served by
`GET /api/photos/:key`. Add moderation (Cloudflare Images, or a manual review
queue) before you let photos go live.

## 5. Three things I changed from the brief — and why

**Demo profiles use illustrated avatars, not real people's photos.**
`is_demo = 1` on all 8 seeded profiles and the UI labels them "Demo profile".
Putting real Kenyans' photos on fake profiles is impersonation, and it is a
problem under the Kenya Data Protection Act 2019 (consent, purpose limitation).
To swap in real imagery, use photos you have licensed or AI-generated portraits:
change `avatarFor()` in `public/app.js` to return a URL instead of the SVG.

**The social-proof line is a config value, not hardcoded.**
`config.social_proof` defaults to "Join verified singles across Kenya". Set it to
a number only when that number is true:

```sql
UPDATE config SET value = '1,200+ verified singles in Nairobi this week' WHERE key = 'social_proof';
```

Fabricated social proof is a consumer-protection risk and, in Kenya, a
misleading-representation risk under the Consumer Protection Act 2012.

**ID documents are private.**
Verification uploads go to `verification/{userId}/…` in R2, and
`GET /api/photos/*` explicitly refuses that prefix. Before you launch, decide and
document:
- what legal basis you rely on for processing ID data (consent is the usual one),
- how long you keep it (delete after review is the safest default),
- who can access it,
- how a user requests deletion.

You will also want a privacy policy and terms of service before collecting IDs.

## 6. Data model

| Table | Purpose |
|---|---|
| `users` | Profiles, credentials, premium/boost state, verification status |
| `sessions` | Hashed session tokens (30-day cookie) |
| `email_tokens` | Email verification links (48-hour expiry, single use) |
| `likes` | One row per like; mutual likes create a `matches` row |
| `matches` | Conversation pairs, with an `unmatched` flag |
| `messages` | Text, photo, and voice-note messages |
| `blocks` / `reports` | Safety actions |
| `payments` | M-Pesa payment records |
| `coach_picks` | One coach pick per user per day |
| `config` | Editable site copy and prices |

## 7. API

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/signup` | multipart: profile fields + `photo1..3` |
| GET | `/api/auth/verify?token=` | redirects to `/#/verified` |
| POST | `/api/auth/login` | sets session cookie |
| POST | `/api/auth/logout` | clears session |
| POST | `/api/auth/resend` | resends verification |
| GET/PATCH | `/api/me` | own profile |
| GET | `/api/discover` | verified first; locked unless premium |
| POST | `/api/likes` | `{ to_user }` |
| GET | `/api/likes` | who liked you; locked unless premium |
| GET | `/api/matches` | conversations |
| GET/POST | `/api/chat/:matchId` | messages |
| POST | `/api/chat/:matchId/block` \| `/report` \| `/unmatch` | safety |
| GET | `/api/coach` | today's pick |
| POST/GET | `/api/verification` | ID + selfie upload, status |
| GET | `/api/plans` | prices + payment field config |
| POST | `/api/premium/checkout` \| `/api/boost/checkout` | `{ plan, payer_ref }` |
| POST | `/api/payments/webhook` | Instasend callback; requires `x-webhook-secret` |
| GET | `/api/payments/:id` | settle + read one payment's status |
| GET | `/api/config` | public site copy |
| POST | `/api/photos` | add a photo |
| GET | `/api/photos/:key` | serve a photo (never `verification/`) |

## 8. Security notes

- Passwords: PBKDF2-SHA256, 100,000 iterations, per-user salt.
- Sessions: 32 random bytes, only the SHA-256 hash is stored; `HttpOnly; Secure; SameSite=Lax`.
- All chat and match routes check that the caller is a participant.
- Rate limiting is **not** implemented. Add Cloudflare Rate Limiting rules on
  `/api/auth/*` before launch — this is the main abuse vector on a free-tier app.
- The payment webhook requires `PAYMENT_WEBHOOK_SECRET`; without it every callback
  is rejected with 401, so payments will never fulfil. Set it before going live.
