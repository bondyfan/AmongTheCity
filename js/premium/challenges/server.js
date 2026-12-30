// Local, process-scoped private shares. Never publish to a ranked service.
// A bearer link is sufficient to drive or reply on that exact course. Only a
// verified subscriber may define a course. Replies cannot prolong its lifetime.
import { isAccountUid, verifiedPremium } from '../billing/entitlement.js';
import { validateRoute } from '../routes/validation.js';
import { fields, MAX_BYTES, PATH, readJson, validId } from './protocol.js';
import { validRun } from './race.js';

const DAY = 86400000;
const headers = { 'content-type': 'application/json', 'cache-control': 'private, no-store' };
const reject = status => new Response('{}', { status, headers });

export function createChallengeServer({ env, authenticate, now = Date.now }) {
  const links = new Map();
  let bytes = 0;

  function prune() {
    const time = now();
    for (const [id, entry] of links) {
      if (entry.group.expires <= time) {
        bytes -= entry.bytes;
        links.delete(id);
      }
    }
  }

  function store(group, route, ghost) {
    if (ghost !== null && !validRun(route, ghost)) return reject(422);
    prune();
    if (group.expires <= now()) return reject(404);
    const id = crypto.randomUUID();
    const json = JSON.stringify({ v: 1, id, route, ghost });
    const length = new TextEncoder().encode(json).length;
    if (length > MAX_BYTES) return reject(413);
    if (links.size >= 256 || bytes + length > 24 * 1024 * 1024 ||
        group.count >= 25 || links.has(id)) return reject(429);
    bytes += length;
    group.count++;
    links.set(id, { json, bytes: length, group });
    return new Response(JSON.stringify({ id }), { headers });
  }

  return async request => {
    const url = new URL(request.url);
    if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return reject(403);
    if (url.search || !url.pathname.startsWith(PATH)) return reject(404);
    const action = url.pathname.slice(PATH.length);
    if (!['create', 'read', 'reply'].includes(action)) return reject(404);
    const data = await readJson(request, action === 'read' ? 100 : MAX_BYTES);
    if (!data) return reject(400);
    prune();
    if (action === 'create') {
      if (!fields(data, ['uid', 'route', 'ghost']) || !isAccountUid(data.uid)) return reject(400);
      const route = validateRoute(data.route);
      if (!route) return reject(422);
      let uid;
      try { uid = await authenticate(request); } catch { return reject(503); }
      if (!isAccountUid(uid) || uid !== data.uid) return reject(401);
      if (!await verifiedPremium(env, uid)) return reject(403);
      let count = 0;
      for (const { group } of links.values()) {
        if (group.uid === uid && ++count >= 80) return reject(429);
      }
      return store({ uid, expires: now() + DAY, count: 0 }, route, data.ghost);
    }
    if (!fields(data, action === 'read' ? ['id'] : ['id', 'ghost']) || !validId(data.id)) return reject(400);
    const entry = links.get(data.id);
    if (!entry) return reject(404);
    if (action === 'read') return new Response(entry.json, { headers });
    if (!data.ghost) return reject(422);
    return store(entry.group, JSON.parse(entry.json).route, data.ghost);
  };
}
