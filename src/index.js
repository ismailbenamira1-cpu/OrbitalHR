// Legacy Worker entrypoint: never accept API requests through this alternate path.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api' || path.startsWith('/api/')) {
      return new Response(JSON.stringify({error:'Use the authenticated Pages application API.'}), {status:410,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    }
    return env.ASSETS.fetch(request);
  }
};
