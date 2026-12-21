// One private SQLite object per Google subject, shared by both game worlds.
// The public uid is generated independently. Email addresses and Google tokens
// never enter persistence, peer packets or the WebSocket URL.
import { DurableObject } from 'cloudflare:workers';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'jose';
import manifest from '../../../public/assets/people/manifest.json';
import { setCatalog, entry } from '../../../js/characters/cast.js';
import { validLook, decodeLook } from '../../../js/characters/appearance.js';
import { sanitizeName } from '../../../js/nickname.js';
import { checkpoint } from './checkpoints.js';

setCatalog(manifest.avatars);
export const WORLDS = ['relaxed', 'realistic'];
const google = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const random = () => crypto.randomUUID().replaceAll('-', '');
const hash = async input => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};
const keyRE = /^([a-f0-9]{64})\.([a-f0-9]{32})$/;
const fail = status => ({ status });
const ok = data => ({ status: 200, ...data });
// Only the signed-in tab gets this hint. Keep it out of tickets, public
// characters and socket attachments. A subsequent login decides it anew.
const devAccess = p => p.autoDev === true ? { devModeMs: Math.max(0, p.until - Date.now()) } : {};
const ownProfile = p => ok({ character: p.character, positions: p.positions ?? {}, ...devAccess(p) });

export class PlayerProfile extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  }
  load() {
    const row = this.sql.exec('SELECT data FROM profile WHERE id=1').toArray()[0];
    return row && JSON.parse(row.data);
  }
  save(p) {
    this.sql.exec('INSERT OR REPLACE INTO profile(id,data) VALUES(1,?)', JSON.stringify(p));
  }
  signIn(secretHash, autoDev = false) {
    const p = this.load() || { uid: 'p' + random(), character: null };
    p.session = secretHash;
    p.autoDev = autoDev;
    p.until = Date.now() + 12 * 3600000;
    delete p.ticket;
    this.save(p);
    return ownProfile(p);
  }
  async account(session, action, data) {
    const p = this.load();
    if (!p || p.session !== session || p.until <= Date.now()) return fail(401);
    if (action === 'profile') return ownProfile(p);
    if (action === 'delete') {
      this.sql.exec('DELETE FROM profile');
      return ok({});
    }
    if (action === 'logout') {
      delete p.session;
      delete p.autoDev;
      delete p.ticket;
      this.save(p);
      return ok({});
    }
    if (action === 'character') {
      const { name, look } = data;
      if (!name || typeof name !== 'string' || name !== sanitizeName(name) ||
          !look || validLook(look) !== look || entry(decodeLook(look).head)?.head === false) return fail(422);
      if (p.character && data.version !== p.character.version) return fail(409);
      p.character = { name, look, version: (p.character?.version || 0) + 1 };
      delete p.ticket;
      this.save(p);
      return ok({ character: p.character });
    }
    if (action === 'join' && WORLDS.includes(data.world)) {
      if (!p.character || data.version !== p.character.version) return fail(409);
      p.ticket = { secret: data.secret, world: data.world, until: Date.now() + 30000 };
      this.save(p);
      return ok({ uid: p.uid, character: p.character, position: p.positions?.[data.world] ?? null, ...devAccess(p) });
    }
    return fail(400);
  }
  redeem(secret, world) {
    const p = this.load();
    if (!p?.ticket || !p.character || p.ticket.secret !== secret || p.ticket.world !== world ||
        p.until <= Date.now() || p.ticket.until <= Date.now()) return null;
    delete p.ticket;
    const visit = random();
    (p.visits ??= {})[world] = visit;
    this.save(p);
    return { uid: p.uid, nm: p.character.name, ap: p.character.look, world, visit };
  }
  // Internal room RPC only. Never resurrect a deleted profile or overwrite
  // a newer connection when an old socket closes late.
  remember(uid, world, visit, point, at) {
    const p = this.load();
    if (!p?.character || p.uid !== uid || !WORLDS.includes(world) || !visit ||
        p.visits?.[world] !== visit || !Number.isSafeInteger(at) || p.positions?.[world]?.at > at) return;
    const safe = checkpoint(point);
    if (!safe) return;
    (p.positions ??= {})[world] = { ...safe, at };
    this.save(p);
  }
}

export function localTest(req, env) {
  return env.TEST_ROOMS === '1' && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(req.url).hostname);
}
const profile = (env, id) => env.PROFILES.getByName(id, { locationHint: 'weur' });

export async function account(req, env, action) {
  if (!env.GOOGLE_CLIENT_ID) return fail(503);
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || auth.length > 5000) return fail(401);
  const token = auth.slice(7);
  if (action === 'login') {
    let payload;
    try {
      const keys = localTest(req, env) && env.LOCAL_OAUTH_JWK
        ? createLocalJWKSet({ keys: [JSON.parse(env.LOCAL_OAUTH_JWK)] }) : google;
      ({ payload } = await jwtVerify(token, keys, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: env.GOOGLE_CLIENT_ID, algorithms: ['RS256'],
        requiredClaims: ['sub', 'iat', 'exp'], maxTokenAge: '1h', clockTolerance: 5,
      }));
    } catch { return fail(401); }
    if (!payload.sub || typeof payload.sub !== 'string' ||
        (payload.azp && payload.azp !== env.GOOGLE_CLIENT_ID)) return fail(401);
    if (payload.email_verified !== true || typeof payload.email !== 'string' ||
        !/^[^@\s]+@(?:gmail|googlemail)\.com$/i.test(payload.email)) return fail(403);
    const id = await hash('among-the-city:google:' + payload.sub);
    const secret = random();
    const autoDev = !!env.DEV_ACCOUNT_EMAIL && payload.email.toLowerCase() === env.DEV_ACCOUNT_EMAIL.toLowerCase();
    const res = await profile(env, id).signIn(await hash(secret), autoDev);
    return { ...res, session: id + '.' + secret };
  }
  const m = keyRE.exec(token);
  if (!m) return fail(401);
  const len = Number(req.headers.get('content-length'));
  if (!Number.isInteger(len) || len <= 0 || len > 1024) return fail(400);
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object') return fail(400);
  const secret = random();
  const res = await profile(env, m[1]).account(await hash(m[2]), action,
    { ...data, secret: action === 'join' ? await hash(secret) : null });
  if (res.status === 200 && action === 'join') res.ticket = m[1] + '.' + secret;
  return res;
}

// Only the fixed subprotocol is echoed. Consume the single-use ticket before
// upgrading and never forward the caller's headers as a trusted identity.
export async function redeem(req, env, world) {
  const [protocol, ticket, ...rest] = (req.headers.get('Sec-WebSocket-Protocol') || '').split(/,\s*/);
  const m = keyRE.exec(ticket || '');
  if (protocol !== 'atc-v2' || rest.length || !m) return null;
  const player = await profile(env, m[1]).redeem(await hash(m[2]), world);
  return player && { ...player, profile: m[1] };
}
