export function serveProfilePage(req, url) {
  if (url.hostname !== 'plugins.irongateindustries.com' || !url.pathname.startsWith('/people/')) {
    return null;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const numbered = /^\/people\/[1-9][0-9]*\/?$/.test(url.pathname);
  const legacy = url.pathname === '/people/' && url.searchParams.has('username');
  if (!numbered && !legacy) return Response.redirect(new URL('/repo/', url), 302);

  return fetch(new URL('/assets/public-profile.html', url), { method: req.method });
}
