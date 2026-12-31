// One private SQLite object per Google subject, shared by both game worlds.
// The public uid is generated independently. Email addresses and Google tokens
// never enter persistence, peer packets or the WebSocket URL.
import { DurableObject } from 'cloudflare:workers';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'jose';
import manifest from '../../../public/assets/people/manifest.json';
import hgManifest from '../../../public/assets/people/hg/manifest.json';
import { setCatalog, entry } from '../../../js/characters/cast.js';
import { validLook, decodeLook } from '../../../js/characters/appearance.js';
import { sanitizeName } from '../../../js/nickname.js';
import { parse, SAVE_VERSION } from '../../../js/savegame.js';
import { validSaveSlot, freeSlot, freeSlotId, characterNameKey } from '../../../js/free-slots.js';
import { accountBodyLimit, sessionSeconds } from '../../account-proxy.js';
import { verifiedPremium, verifiedPremiumUntil } from '../../../js/premium/billing/entitlement.js';
import { feedbackCommand } from './feedback.js';
import { authorizeCharacterLook } from '../../../js/premium/creator/authorize.js';
import { checkpoint } from './checkpoints.js';

// The profile validator needs both catalogues even when a client streams
// the matching meshes later. Only the small JSON tables belong here.
setCatalog([...manifest.avatars, ...hgManifest.avatars]);
export const WORLDS = ['relaxed', 'realistic'];
const google = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const random = () => crypto.randomUUID().replaceAll('-', '');
const hash = async input => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};
const keyRE = /^([a-f0-9]{64})\.([a-f0-9]{32})$/;
const taken = mode => ({status:409,error:'name_taken',...(mode && {mode})});
const soloId = slot => freeSlotId(slot) || (slot.startsWith('atc-save-free') ? 'ordinary' : null);
const regionalSuffixes = ['-us-cape','-be-liege'];
const fail = status => ({ status });
const ok = data => ({ status: 200, ...data });
// The switch can only opt into a grant on an already verified owner profile.
const premiumAllowed = (env, p, data) => p.autoDev === true
  ? data.adminEnabled === true : verifiedPremium(env, p.uid);
// Only the signed-in tab gets this hint. Keep it out of tickets, public
// characters and socket attachments. A subsequent login decides it anew.
const devAccess = p => p.autoDev === true ? { devModeMs: Math.min(12 * 3600000, Math.max(0, p.until - Date.now())) } : {};
const revisionRE = /^[a-f0-9-]{36}$/;

export class PlayerProfile extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS saves (slot TEXT PRIMARY KEY, revision TEXT NOT NULL, data TEXT)');
    // Keep retired snapshots intact, but present a new revision and an empty
    // slot to clients. Old tabs cannot revive them using the previous revision.
    if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE name='retired_regions'").toArray().length) {
      ctx.storage.transactionSync(() => {
        this.sql.exec('CREATE TABLE retired_regions(slot TEXT PRIMARY KEY, revision TEXT NOT NULL)');
        this.sql.exec(`CREATE VIEW live_saves AS SELECT s.slot, COALESCE(r.revision,s.revision) AS revision,
          CASE WHEN r.slot IS NULL THEN s.data END AS data FROM saves s LEFT JOIN retired_regions r USING(slot)`);
        // A pre-existing tombstone proves ownership only for an ID-specific
        // slot. Legacy ordinary slots can hold unrelated names in each region.
        for (const {slot} of this.sql.exec("SELECT slot FROM saves WHERE data IS NULL AND slot LIKE 'atc-save-free-p-%'").toArray()) {
          const id=freeSlotId(slot);
          if (id && slot===freeSlot(id)) this.retireRegions(slot);
        }
      });
    }
  }
  retireRegions(primary, key) {
    for (const suffix of regionalSuffixes) {
      const slot=primary+suffix;
      const row=this.sql.exec("SELECT json_extract(data,'$.freeCharacter.name') AS name FROM live_saves WHERE slot=? AND data IS NOT NULL",slot).toArray()[0];
      if (row && (!key || characterNameKey(row.name)===key))
        this.sql.exec('INSERT INTO retired_regions VALUES(?,?)',slot,crypto.randomUUID());
    }
  }
  load() {
    const row = this.sql.exec('SELECT data FROM profile WHERE id=1').toArray()[0];
    return row && JSON.parse(row.data);
  }
  save(p) {
    this.sql.exec('INSERT OR REPLACE INTO profile(id,data) VALUES(1,?)', JSON.stringify(p));
  }
  ownProfile(p) {
    const saves = {};
    for (const { slot, revision, data } of this.sql.exec('SELECT * FROM live_saves'))
      saves[slot] = { revision, state: data ? JSON.parse(data) : null };
    return ok({ uid: p.uid, character: p.character, positions: p.positions ?? {}, saves, ...devAccess(p) });
  }
  hasSoloName(key,except) {
    for (const row of this.sql.exec("SELECT slot,json_extract(data,'$.freeCharacter.name') AS name FROM live_saves WHERE data IS NOT NULL")) {
      if (soloId(row.slot) && soloId(row.slot)!==except && characterNameKey(row.name)===key) return true;
    }
    return false;
  }
  // Synchronous compare and swap. Keep a revision on reset so an old tab
  // cannot resurrect a cleared campaign. Retrying the same write is safe.
  saveGame(p, { uid, slot, base, revision, state }) {
    if (uid !== p.uid || !validSaveSlot(slot) ||
        typeof revision !== 'string' || !revisionRE.test(revision)) return fail(422);
    const old = this.sql.exec("SELECT revision,json_extract(data,'$.freeCharacter.name') AS name FROM live_saves WHERE slot=?",slot).toArray()[0];
    const current = old?.revision ?? null;
    if (current === revision) return ok({ revision });
    if (current !== base) return fail(409);
    const primary=soloId(slot) && freeSlot(freeSlotId(slot));
    const before=characterNameKey(old?.name);
    let json = null;
    if (state !== null) {
      if (state?.v !== SAVE_VERSION || !Number.isSafeInteger(state.savedAt) || state.savedAt <= 0) return fail(422);
      const clean = parse(JSON.stringify(state));
      if (!clean.ok || (freeSlotId(slot) && !clean.state.freeCharacter)) return fail(422);
      const key=characterNameKey(clean.state.freeCharacter?.name);
      if (primary && primary!==slot && !before &&
          this.sql.exec('SELECT 1 FROM saves WHERE slot=? AND data IS NULL',primary).toArray().length) return fail(409);
      if (key && primary && key!==before && this.hasSoloName(key,soloId(slot))) return taken('solo');
      json = JSON.stringify(clean.state);
    } else if (primary===slot && before) {
      this.retireRegions(primary,before);
    }
    if (primary && primary!==slot) this.sql.exec('DELETE FROM retired_regions WHERE slot=?',slot);
    this.sql.exec('INSERT OR REPLACE INTO saves(slot,revision,data) VALUES(?,?,?)',slot,revision,json);
    return ok({ revision });
  }
  async signIn(secretHash, autoDev, verifiedEmail) {
    const p = this.load() || { uid: 'p' + random(), character: null };
    await this.ctx.blockConcurrencyWhile(() =>
      this.env.SOCIAL.getByName('friends').register(p.uid, p.character?.name, verifiedEmail));
    p.social = true;
    delete p.desktop;
    p.session = secretHash;
    p.autoDev = autoDev;
    p.until = Date.now() + sessionSeconds * 1000;
    delete p.ticket;
    this.save(p);
    return this.ownProfile(p);
  }
  // Only an authenticated user can mint this single-use handoff. Bind it
  // to the initiating installation and rotate the session on redemption.
  exchangeDesktop(code, challenge, next) {
    const p = this.load(), d = p?.desktop;
    if (!d || d.code !== code || d.challenge !== challenge || d.until <= Date.now() ||
        !p.session || p.until <= Date.now()) return fail(401);
    delete p.desktop;
    delete p.ticket;
    p.session = next;
    this.save(p);
    return ok({ uid:p.uid });
  }
  async leaveWorlds(p) {
    // Drop the old character before its name is reused. Only address rooms
    // visited by the authenticated profile, never a world supplied by a client.
    await Promise.all(WORLDS.filter(world=>p.visits?.[world]).map(async world=>{
      const room=this.env.COOP.getByName(world,{locationHint:'weur'});
      const response=await room.fetch('https://coop/profile/leave',{method:'POST',headers:{'x-atc-uid':p.uid}});
      if (!response.ok) throw Error('Could not close the old character');
    }));
  }
  async account(session, action, data) {
    const p = this.load();
    if (!p || p.session !== session || p.until <= Date.now()) return fail(401);
    // Serialize issuance with sign-in, revocation and account deletion. Only
    // public identity goes to the hub. This never touches a world ticket.
    if (action === 'profile' && data.social === true) {
      if (data.uid !== p.uid) return fail(409);
      if (!p.social) { p.social = true; this.save(p); }
      const ticket = await this.ctx.blockConcurrencyWhile(() =>
        this.env.SOCIAL.getByName('friends').issue(p.uid, p.character?.name, p.until));
      return ticket ? ok({ticket}) : fail(429);
    }
    if (action === 'profile') {
      p.until = Date.now() + sessionSeconds * 1000;
      this.save(p);
      return this.ownProfile(p);
    }
    if (data.uid !== undefined && data.uid !== p.uid) return fail(409);
    if (action === 'feedback') {
      if (data.uid !== p.uid) return fail(409);
      const command = feedbackCommand(data);
      if (!command) return fail(422);
      if (command.op === 'create') {
        // The tab may opt out of an existing owner grant. It cannot grant one.
        const allowed = await premiumAllowed(this.env, p, data);
        const current = this.load();
        if (current?.session !== session || current.until <= Date.now()) return fail(401);
        if (!allowed) return { status:403, error:'premium_required' };
      }
      return this.env.SOCIAL.getByName('friends').feedback(p.uid, command);
    }
    if (action === 'desktop') {
      if (data.uid !== p.uid || typeof data.challenge !== 'string' || !/^[a-f0-9]{64}$/.test(data.challenge))
        return fail(422);
      p.desktop = { code:data.secret, challenge:data.challenge, until:Date.now() + 60000 };
      this.save(p);
      return ok({});
    }
    if (action === 'save') return this.saveGame(p, data);
    if (action === 'delete') {
      // Older game tabs only asked to delete a multiplayer character.
      if (data.uid !== p.uid) return fail(409);
      await this.ctx.blockConcurrencyWhile(async()=>{
        await this.leaveWorlds(p);
        if (p.social) await this.env.SOCIAL.getByName('friends').revoke(p.uid,true);
      });
      this.sql.exec('DELETE FROM retired_regions');
      this.sql.exec('DELETE FROM saves');
      this.sql.exec('DELETE FROM profile');
      return ok({});
    }
    if (action === 'logout') {
      if (p.social) await this.ctx.blockConcurrencyWhile(() => this.env.SOCIAL.getByName('friends').revoke(p.uid, false));
      delete p.session;
      delete p.desktop;
      delete p.autoDev;
      delete p.ticket;
      this.save(p);
      return ok({});
    }
    if (action === 'character') {
      if (data.remove === true) {
        if (data.uid !== p.uid || !p.character || data.version !== p.character.version) return fail(409);
        return this.ctx.blockConcurrencyWhile(async () => {
          await this.leaveWorlds(p);
          await this.env.SOCIAL.getByName('friends').releaseCharacter(p.uid);
          // Keep the high-water mark so an old tab cannot edit a replacement.
          p.lastCharacterVersion = p.character.version;
          p.character = null;
          delete p.positions;
          delete p.ticket;
          delete p.visits;
          this.save(p);
          return ok({ character: null, positions: {} });
        });
      }
      const { name, look } = data;
      if (!name || typeof name !== 'string' || name !== sanitizeName(name) ||
          !look || validLook(look) !== look || entry(decodeLook(look).head)?.head === false) return fail(422);
      if ((data.version ?? 0) !== (p.character?.version ?? 0)) return fail(409);
      if (!characterNameKey(name)) return fail(422);
      return this.ctx.blockConcurrencyWhile(async()=>{
        // Legacy looks remain valid for older clients. New HG selections
        // use the verified account, never the premium flag from the browser.
        if (entry(decodeLook(look).body)?.hg && !p.autoDev &&
            !await authorizeCharacterLook(this.env,p,{look,version:p.character?.version}))
          return {status:403,error:'premium_required'};
        if (!await this.env.SOCIAL.getByName('friends').rename(p.uid,name)) return taken();
        if (p.character && p.character.name!==name) await this.leaveWorlds(p);
        p.social=true;
        p.character = { name, look, version: (p.character?.version ?? p.lastCharacterVersion ?? 0) + 1 };
        delete p.ticket;
        this.save(p);
        return ok({ character: p.character });
      });
    }
    if (action === 'join' && WORLDS.includes(data.world)) {
      if (!p.character || data.version !== p.character.version) return fail(409);
      return this.ctx.blockConcurrencyWhile(async()=>{
        if (data.world === 'relaxed' && !await premiumAllowed(this.env, p, data))
          return { status:403, error:'premium_required' };
        if (!await this.env.SOCIAL.getByName('friends').rename(p.uid,p.character.name)) return taken();
        p.social=true;
        p.ticket = { secret: data.secret, world: data.world, until: Date.now() + 30000 };
        this.save(p);
        return ok({ uid: p.uid, character: p.character, position: p.positions?.[data.world] ?? null, ...devAccess(p) });
      });
    }
    return fail(400);
  }
  async redeem(secret, world) {
    const p = this.load();
    if (!p?.ticket || !p.character || p.ticket.secret !== secret || p.ticket.world !== world ||
        p.until <= Date.now() || p.ticket.until <= Date.now()) return null;
    return this.ctx.blockConcurrencyWhile(async () => {
      // Recheck on upgrade, including tickets issued before a membership changed.
      const accessUntil = world === 'relaxed'
        ? (p.autoDev === true ? p.until : await verifiedPremiumUntil(this.env, p.uid)) : null;
      const now = Date.now();
      const allowed = p.until > now && p.ticket.until > now && (accessUntil === null || accessUntil > now);
      delete p.ticket;
      if (!allowed) { this.save(p); return null; }
      const visit = random();
      (p.visits ??= {})[world] = visit;
      this.save(p);
      return { uid: p.uid, nm: p.character.name, ap: p.character.look, world, visit,
        ...(accessUntil && { accessUntil }) };
    });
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
    const email = payload.email.toLowerCase();
    const autoDev = [env.DEV_ACCOUNT_EMAIL, ...(env.ADDITIONAL_DEV_ACCOUNT_EMAILS || '').split(',')]
      .some(address => address?.trim().toLowerCase() === email);
    const res = await profile(env, id).signIn(await hash(secret), autoDev, payload.email);
    return { ...res, session: id + '.' + secret };
  }
  const m = keyRE.exec(token);
  if (!m) return fail(401);
  const len = Number(req.headers.get('content-length'));
  if (!Number.isInteger(len) || len <= 0 || len > accountBodyLimit(action)) return fail(400);
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object') return fail(400);
  const secret = random();
  if (action === 'exchange') {
    if (typeof data.verifier !== 'string' || !/^[a-f0-9]{64}$/.test(data.verifier)) return fail(401);
    const res = await profile(env, m[1]).exchangeDesktop(await hash(m[2]), await hash(data.verifier), await hash(secret));
    if (res.status === 200) res.session = m[1] + '.' + secret;
    return res;
  }
  const res = await profile(env, m[1]).account(await hash(m[2]), action,
    { ...data, secret: action === 'join' || action === 'desktop' ? await hash(secret) : null });
  if (res.status === 200 && action === 'desktop') res.code = m[1] + '.' + secret;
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
