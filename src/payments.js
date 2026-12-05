// Payment providers.
//
// The active provider is chosen by the `payment_provider` config row
// (default: 'instasend'). Each adapter takes a payment record and returns
// { message, status, provider_ref? }.
//
// Nothing here invents an endpoint: the Instasend URL comes from
// env.INSTASEND_API_URL so you can point it at whatever Instasend documents.

export async function startPayment(env, { payment, plan, user, payerRef }) {
  const provider = await getProvider(env);
  if (provider === 'instasend') return instasend(env, { payment, plan, user, payerRef });
  if (provider === 'mpesa') return mpesa(env, { payment, plan, user, payerRef });
  throw Object.assign(new Error(`Unknown payment provider: ${provider}`), { status: 500 });
}

async function getProvider(env) {
  const row = await env.DB.prepare("SELECT value FROM config WHERE key = 'payment_provider'").first();
  return (row?.value || env.PAYMENT_PROVIDER || 'instasend').toLowerCase();
}

// ---------------------------------------------------------------------------
// Instasend
// ---------------------------------------------------------------------------
// Expected secrets / vars:
//   wrangler secret put INSTASEND_API_KEY
//   wrangler secret put INSTASEND_API_URL      (the full charge endpoint)
//   wrangler secret put INSTASEND_CALLBACK_URL (where Instasend posts the result)
//   wrangler var     INSTASEND_CHANNEL_ID      (optional, if Instasend uses one)
//
// ADJUST THE REQUEST BODY to match Instasend's documented schema. The shape
// below is the common Kenyan-collection pattern: amount, currency, phone,
// a reference you can reconcile, and a callback URL.
async function instasend(env, { payment, plan, user, payerRef }) {
  if (!env.INSTASEND_API_URL || !env.INSTASEND_API_KEY) {
    // Not configured yet — tell the customer what to do rather than 500.
    return {
      status: 'pending',
      message: `Pay KES ${plan.amount} from ${payerRef}. Your access unlocks as soon as the payment is confirmed.`,
    };
  }

  const body = {
    amount: plan.amount,
    currency: 'KES',
    phone: normalizePhone(payerRef),
    reference: payment.id,
    description: plan.label,
    callback_url: env.INSTASEND_CALLBACK_URL,
    ...(env.INSTASEND_CHANNEL_ID ? { channel_id: env.INSTASEND_CHANNEL_ID } : {}),
  };

  const res = await fetch(env.INSTASEND_API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.INSTASEND_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    await env.DB.prepare("UPDATE payments SET status = 'failed' WHERE id = ?")
      .bind(payment.id).run();
    throw Object.assign(
      new Error(data.message || 'Instasend rejected the payment request'),
      { status: 502 }
    );
  }

  const providerRef = data.transaction_id || data.reference || data.id || null;
  if (providerRef) {
    await env.DB.prepare('UPDATE payments SET provider_ref = ? WHERE id = ?')
      .bind(providerRef, payment.id).run();
  }

  return {
    status: 'pending',
    provider_ref: providerRef,
    message: `Check your phone for the Instasend prompt (KES ${plan.amount}).`,
  };
}

// ---------------------------------------------------------------------------
// M-Pesa Daraja (kept as a fallback)
// ---------------------------------------------------------------------------
async function mpesa(env, { payment, plan, payerRef }) {
  if (!env.MPESA_CONSUMER_KEY) {
    return {
      status: 'pending',
      message: `Pay KES ${plan.amount} from ${payerRef}. Your access unlocks once payment is confirmed.`,
    };
  }
  // TODO: POST to https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest
  return { status: 'pending', message: `Check your phone for the M-Pesa prompt (KES ${plan.amount}).` };
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------
// Accepts 0712345678, 254712345678, +254712345678 → 254712345678
export function normalizePhone(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return '254' + digits.slice(1);
  if (digits.length === 9) return '254' + digits;
  return digits;
}

export function isValidPayerRef(input) {
  const digits = String(input || '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 12;
}

// ---------------------------------------------------------------------------
// Polling fallback
//
// Used when Instasend does not push a callback (or the callback is missed).
// Driven by the cron trigger in wrangler.jsonc, and also callable on demand
// from GET /api/payments/:id so the checkout screen can settle immediately.
//
// Requires: wrangler secret put INSTASEND_STATUS_URL
//   The URL Instasend documents for checking a transaction. We append
//   ?reference=<our payment id> (and transaction_id when known).
// ---------------------------------------------------------------------------
export async function pollPaymentStatus(env, payment) {
  if (!env.INSTASEND_STATUS_URL || !env.INSTASEND_API_KEY) {
    return { status: 'unknown', reason: 'not_configured' };
  }

  const url = new URL(env.INSTASEND_STATUS_URL);
  url.searchParams.set('reference', payment.id);
  if (payment.provider_ref) url.searchParams.set('transaction_id', payment.provider_ref);

  let res;
  try {
    res = await fetch(url.toString(), {
      headers: { authorization: `Bearer ${env.INSTASEND_API_KEY}` },
    });
  } catch (e) {
    return { status: 'unknown', reason: 'network_error' };
  }

  if (!res.ok) return { status: 'unknown', reason: `http_${res.status}` };

  const data = await res.json().catch(() => ({}));
  const raw = String(data.status || data.payment_status || data.state || '').toLowerCase();
  const providerRef = data.transaction_id || data.provider_ref || data.reference || null;

  if (['success', 'successful', 'paid', 'completed', 'complete'].includes(raw)) {
    return { status: 'paid', providerRef };
  }
  if (['failed', 'cancelled', 'canceled', 'rejected', 'expired'].includes(raw)) {
    return { status: 'failed', providerRef };
  }
  return { status: 'pending', providerRef };
}

// Settle one payment: poll, then apply the result. Returns the final status.
export async function settlePayment(env, payment) {
  if (payment.status !== 'pending') return payment.status;

  const result = await pollPaymentStatus(env, payment);

  if (result.status === 'paid') {
    await fulfilPayment(env, { paymentId: payment.id, providerRef: result.providerRef });
    return 'paid';
  }

  if (result.status === 'failed') {
    await env.DB.prepare(
      "UPDATE payments SET status = 'failed', checked_at = datetime('now') WHERE id = ?"
    ).bind(payment.id).run();
    return 'failed';
  }

  await env.DB.prepare(
    `UPDATE payments SET checked_at = datetime('now'), poll_attempts = poll_attempts + 1
     WHERE id = ?`
  ).bind(payment.id).run();
  return 'pending';
}

// Cron entry point. Sweeps pending payments and expires stale ones.
export async function pollPendingPayments(env, { limit = 20 } = {}) {
  // Anything still pending after 2 days is dead — the customer never paid.
  await env.DB.prepare(
    `UPDATE payments SET status = 'failed'
     WHERE status = 'pending' AND created_at < datetime('now', '-2 days')`
  ).run();

  const rows = await env.DB.prepare(
    `SELECT * FROM payments
     WHERE status = 'pending'
       AND created_at > datetime('now', '-2 days')
       AND (checked_at IS NULL OR checked_at < datetime('now', '-60 seconds'))
     ORDER BY created_at ASC
     LIMIT ?`
  ).bind(limit).all();

  let paid = 0, failed = 0, pending = 0;
  for (const payment of rows.results) {
    const status = await settlePayment(env, payment);
    if (status === 'paid') paid++;
    else if (status === 'failed') failed++;
    else pending++;
  }

  return { checked: rows.results.length, paid, failed, pending };
}

// ---------------------------------------------------------------------------
// Granting access after a confirmed payment. Call this from your webhook.
// ---------------------------------------------------------------------------
export async function fulfilPayment(env, { paymentId, providerRef }) {
  const payment = await env.DB.prepare('SELECT * FROM payments WHERE id = ?')
    .bind(paymentId).first();
  if (!payment) throw new Error('Unknown payment');
  if (payment.status === 'paid') return { ok: true, already: true };

  const plan = planFor(payment.product);
  if (!plan) throw new Error('Unknown product');

  const statements = [
    env.DB.prepare(
      `UPDATE payments SET status = 'paid', paid_at = datetime('now'), provider_ref = COALESCE(?, provider_ref)
       WHERE id = ?`
    ).bind(providerRef || null, paymentId),
  ];

  if (payment.product.startsWith('premium_')) {
    statements.push(env.DB.prepare(
      `UPDATE users
       SET is_premium = 1,
           premium_until = datetime(COALESCE(NULLIF(premium_until, ''), 'now'), '+' || ? || ' days')
       WHERE id = ?`
    ).bind(plan.days, payment.user_id));
  } else {
    statements.push(env.DB.prepare(
      `UPDATE users
       SET boost_until = datetime('now', '+' || ? || ' hours')
       WHERE id = ?`
    ).bind(plan.hours, payment.user_id));
  }

  await env.DB.batch(statements);
  return { ok: true };
}

function planFor(product) {
  return {  premium_day:   { days: 1 },
premium_week:  { days: 7 },
    premium_month: { days: 30 },
    boost_super:   { hours: 1 },
    boost_mega:    { hours: 3 },
  }[product];
}
