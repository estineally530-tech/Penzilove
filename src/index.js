import { handleApi } from './api.js';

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

    return env.ASSETS.fetch(request);
  },
};
