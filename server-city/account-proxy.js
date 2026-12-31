// The browser only sees a host-only HttpOnly cookie on the game's own origin.
// Forward credentials to the configured Worker, never to a client-selected URL.
const cookie = '__Secure-atc';
export const sessionSeconds = 90 * 86400;
export const accountBodyLimit = action => action === 'save' ? 1048576 : action === 'feedback' ? 5120 : 1024;
const sessionRE = /^[a-f0-9]{64}\.[a-f0-9]{32}$/;
const reply = (data, status, value) => {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (value !== undefined) headers['Set-Cookie'] =
    `${cookie}=${value}; Path=/account; Max-Age=${value ? sessionSeconds : 0}; HttpOnly; Secure; SameSite=Strict`;
  return new Response(JSON.stringify(data), { status, headers });
};

export async function accountProxy(request, action, server, worker) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') return reply({}, 403);
  if (!/^(login|profile|save|character|join|logout|delete|desktop|feedback)$/.test(action)) return reply({}, 404);
  const old = request.headers.get('Cookie')?.split(/;\s*/).find(s => s.startsWith(cookie+'='))?.slice(cookie.length+1);
  const supplied = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  // Migrate an existing tab once. Never let a tab replace a different cookie.
  const key = action === 'login' ? supplied : old || (action === 'profile' && supplied);
  if (!key || (action !== 'login' && !sessionRE.test(key))) {
    if (action === 'logout') return reply({}, 200, '');
    return reply({}, action === 'profile' ? 200 : 401);
  }
  try {
    const limit = accountBodyLimit(action);
    if (Number(request.headers.get('Content-Length')) > limit) return reply({}, 413);
    const body = await request.arrayBuffer();
    if (body.byteLength > limit) return reply({}, 413);
    const headers = { Authorization: 'Bearer '+key, 'Content-Type': 'application/json' };
    const ip = request.headers.get('CF-Connecting-IP');
    if (worker && ip) headers['CF-Connecting-IP'] = ip;
    const upstream = new Request(server + '/account/' + action, {
      method:'POST', redirect:'manual', headers, body,
    });
    const res = worker ? await worker.fetch(upstream) : await fetch(upstream);
    const { session, ...data } = await res.json();
    if (action === 'logout' && res.status !== 409) return reply({}, 200, '');
    if (action === 'delete' && res.ok) return reply({}, res.status, '');
    // A stale 401 must not clear a newer login in another tab.
    if (res.status===403 && data.error==='premium_required') return reply({error:'premium_required'},403);
    if (res.status===409 && data.error==='name_taken') {
      const mode=action==='save' && data.mode==='solo' ? 'solo' : undefined;
      return reply({error:'name_taken',mode},409);
    }
    if (!res.ok) return reply({}, res.status);
    if (action === 'login' && !sessionRE.test(session)) return reply({}, 502);
    return reply(data, res.status, action === 'login' ? session : action === 'profile' ? key : undefined);
  } catch {
    return action === 'logout' ? reply({}, 200, '') : reply({}, 503);
  }
}
