import { handleApi } from './api.js';
import { pollPendingPayments } from './payments.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500) console.error(e);
        return new Response(JSON.stringify({ error: e.message || 'Server error' }), {
          status,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
    }

    // Everything else is the static SPA in ./public
    return env.ASSETS.fetch(request);
  },

  // Cron trigger (every 2 minutes) — polls pending Instasend payments.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      pollPendingPayments(env)
        .then((result) => console.log('[payments] poll', JSON.stringify(result)))
        .catch((err) => console.error('[payments] poll failed', err))
    );
  },
};
