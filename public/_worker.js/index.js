import { health, recheck, search } from './api.js';

const routes = new Map([
  ['/api/health', { method: 'GET', handler: health }],
  ['/api/search', { method: 'POST', handler: search }],
  ['/api/recheck', { method: 'POST', handler: recheck }]
]);

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    if (path === '/_worker.js' || path.startsWith('/_worker.js/')) return new Response(null, { status: 404 });
    if (path !== '/api' && !path.startsWith('/api/')) return env.ASSETS.fetch(request);

    const route = routes.get(path);
    if (!route) {
      return Response.json({ error: 'Fishnet API route not found.' }, {
        status: 404, headers: { 'Cache-Control': 'no-store' }
      });
    }
    if (request.method !== route.method) {
      return Response.json({ error: 'Method not allowed.' }, {
        status: 405, headers: { Allow: route.method, 'Cache-Control': 'no-store' }
      });
    }
    return route.handler({ request, env });
  }
};
