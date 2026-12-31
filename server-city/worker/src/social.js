import { DurableObject } from 'cloudflare:workers';
import { Duels, check, Refusal } from './duel.js';
import { characterNameKey } from '../../../js/free-slots.js';
import { Directory } from './directory.js';
import { FeedbackBoard } from './feedback.js';

const uuid = () => crypto.randomUUID();
const peerId = value => typeof value === 'string' && /^p[0-9a-f]{32}$/.test(value);
const key = (a,b) => [a,b].sort().join(':');

// One row per unordered pair, including while a request is pending. All
// mutations are synchronous in this object. No cross-profile partial updates.
export class SocialHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS people(uid TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, rider TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS links(pair TEXT PRIMARY KEY, sender TEXT, recipient TEXT, accepted INTEGER);
      CREATE INDEX IF NOT EXISTS sent ON links(sender);
      CREATE INDEX IF NOT EXISTS inbox ON links(recipient);
      CREATE TABLE IF NOT EXISTS passes(ticket TEXT PRIMARY KEY, uid TEXT, expiry INTEGER, untilMs INTEGER);
      CREATE INDEX IF NOT EXISTS expiry ON passes(expiry);
      CREATE INDEX IF NOT EXISTS owner ON passes(uid);
      CREATE TABLE IF NOT EXISTS duels(id TEXT PRIMARY KEY, data TEXT);
      CREATE TABLE IF NOT EXISTS throttle(uid TEXT PRIMARY KEY, reset INTEGER, count INTEGER); `);
    this.directory = new Directory(this.sql);
    this.board = new FeedbackBoard(ctx.storage);
    this.duels = new Duels(this);
    // Migrate once in stable registration order. Preserve existing profiles,
    // including duplicates. A later owner has to choose a free name to join.
    if (!this.first("SELECT 1 FROM sqlite_master WHERE name='character_claims'")) {
      ctx.storage.transactionSync(()=>{
        this.sql.exec('CREATE TABLE character_claims(uid TEXT PRIMARY KEY, folded TEXT NOT NULL UNIQUE)');
        const legacy=this.sql.exec('SELECT uid,name FROM people WHERE name IS NOT NULL ORDER BY rowid').toArray();
        for (const {uid,name} of legacy) this.#claim(uid,name);
      });
    }
  }
  first(q,...args) { return this.sql.exec(q,...args).toArray()[0]; }
  // Only authenticated PlayerProfile RPC can reach the board. A concurrent
  // account deletion must not be followed by a late post or vote.
  feedback(uid, command) {
    if (!this.first('SELECT 1 FROM people WHERE uid=?', uid)) return { status:401 };
    return this.board.run(uid, command);
  }
  person(uid) {
    return this.first(`SELECT uid,COALESCE(name,username) AS name,rider,username,lookup IS NOT NULL AS hasEmail
      FROM people JOIN handles USING(uid) WHERE uid=?`,uid);
  }
  #claim(uid,name) {
    const folded=characterNameKey(name);
    if (!folded) return false;
    const owner=this.first('SELECT uid FROM character_claims WHERE folded=?',folded);
    if (owner) return owner.uid===uid;
    this.sql.exec('INSERT INTO character_claims(uid,folded) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET folded=excluded.folded',uid,folded);
    return true;
  }
  #ensure(uid,name) {
    if (this.person(uid)) return;
    this.directory.suggest(uid,name);
    this.sql.exec('INSERT INTO people(uid,name,rider) VALUES(?,?,?)',uid,name || null,uuid());
  }
  async register(uid,name,verifiedEmail) {
    const lookup=await this.directory.digest(verifiedEmail);
    this.revoke(uid,false);
    this.#ensure(uid,name);
    // Login carries the authoritative private profile. Reconcile only this
    // account, never infer that another player's reservation has expired.
    if (name) this.rename(uid,name);
    else if (this.first(`SELECT uid FROM people WHERE uid=? AND name IS NOT NULL
      UNION ALL SELECT uid FROM character_claims WHERE uid=?`,uid,uid)) this.releaseCharacter(uid);
    this.directory.bind(uid,lookup);
  }
  links(uid) { return this.sql.exec('SELECT * FROM links WHERE sender=? OR recipient=?',uid,uid).toArray(); }
  friends(a,b) { return !!this.first('SELECT 1 FROM links WHERE pair=? AND accepted=1',key(a,b)); }
  sockets(uid) {
    return this.ctx.getWebSockets(uid).filter(ws => ws.readyState === 1 && this.active(ws));
  }
  active(ws) {
    const s = ws.deserializeAttachment();
    return s && s.until > Date.now() ? s : null;
  }
  send(ws, data) {
    if (ws?.readyState === 1) try { ws.send(JSON.stringify(data)); } catch {}
  }

  // Only PlayerProfile calls these methods. A pass has no embedded account
  // key, is valid for 20 seconds, and is consumed before WebSocket acceptance.
  issue(uid, name, until) {
    const now = Date.now();
    this.sql.exec('DELETE FROM passes WHERE expiry<=?',now);
    if (this.first('SELECT COUNT(*) AS n FROM passes WHERE uid=?',uid).n >= 6) return null;
    this.#ensure(uid,name);
    const ticket = uuid();
    this.sql.exec('INSERT INTO passes VALUES(?,?,?,?)',ticket,uid,now+20000,until);
    return ticket;
  }
  rename(uid,name) {
    if (!this.#claim(uid,name)) return false;
    const before=this.person(uid);
    if (before?.name===name && this.first('SELECT name FROM people WHERE uid=?',uid).name===name) return true;
    if (!before) this.#ensure(uid,name);
    else {
      this.directory.suggest(uid,name);
      this.sql.exec('UPDATE people SET name=? WHERE uid=?',name,uid);
    }
    this.refresh(uid,'rename');
    return true;
  }
  releaseCharacter(uid) {
    // Keep the account handle, social sessions, rider ID and links intact.
    this.sql.exec('DELETE FROM character_claims WHERE uid=?',uid);
    this.sql.exec('UPDATE people SET name=NULL WHERE uid=?',uid);
    this.refresh(uid,'rename');
  }
  revoke(uid, erase) {
    this.sql.exec('DELETE FROM passes WHERE uid=?',uid);
    for (const ws of this.ctx.getWebSockets(uid)) this.drop(ws,4001);
    this.duels.gone({uid});
    if (erase) {
      this.board.erase(uid);
      this.sql.exec('DELETE FROM character_claims WHERE uid=?',uid);
      const peers = this.links(uid).map(l => l.sender === uid ? l.recipient : l.sender);
      this.sql.exec('DELETE FROM links WHERE sender=? OR recipient=?',uid,uid);
      this.sql.exec('DELETE FROM people WHERE uid=?',uid);
      this.sql.exec('DELETE FROM handles WHERE uid=?',uid);
      this.sql.exec('DELETE FROM throttle WHERE uid=?',uid);
      for (const other of peers) this.refresh(other);
    }
  }
  fetch(req) {
    const protocol = req.headers.get('x-social-protocol');
    const ticket = req.headers.get('x-social-ticket');
    const pass = this.first('DELETE FROM passes WHERE ticket=? RETURNING *',ticket);
    const now = Date.now();
    if (!pass || pass.expiry <= now || pass.untilMs <= now) return new Response(null,{status:401});
    const {uid} = pass;
    const tabs = this.sockets(uid).length;
    if (tabs >= 5) return new Response(null,{status:429});
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws,[uid]);
    ws.serializeAttachment({uid, protocol, sid:uuid(), until:pass.untilMs, window:now, frames:0, actions:0});
    this.duels.expire();
    this.refresh(uid, !tabs);
    return new Response(null,{status:101, webSocket:client, headers:{'Sec-WebSocket-Protocol':protocol}});
  }

  refresh(uid, notify = false) {
    const tabs = this.sockets(uid);
    if (!tabs.length && !notify) return;
    const me = this.person(uid);
    if (!me) return;
    const friends = [], incoming = [], outgoing = [];
    for (const link of this.links(uid)) {
      const from = link.sender === uid;
      // A pending exact-email request must not tell the sender who owns
      // that address, or even whether it is registered.
      if (from && link.accepted===null) continue;
      const other = from ? link.recipient : link.sender;
      const list = link.accepted ? friends : from ? outgoing : incoming;
      const online = !!link.accepted && !!this.sockets(other).length;
      const {name,username}=this.person(other);
      list.push({uid:other,name,username,online});
      // Pending contacts can see a renamed player, never presence changes.
      if (notify && (online || notify === 'rename')) this.refresh(other);
    }
    for (const ws of tabs) {
      const state = {uid,username:me.username,emailReady:!!me.hasEmail,rider:me.rider,friends,incoming,outgoing,...this.duels.view(this.active(ws))};
      // Tabs opened before the Pages rollout can exchange usernames too.
      // Never generate, expose or look up a former friend code.
      if (this.active(ws).protocol !== 'atc-social-v2') state.code = me.username;
      this.send(ws, {type:'state', state, now:Date.now()});
    }
  }
  drop(ws, code = 1000) {
    const seat = ws.deserializeAttachment();
    if (!seat) return;
    ws.serializeAttachment(null);
    try { ws.close(code,'closed'); } catch {}
    this.duels.gone(seat);
    if (!this.sockets(seat.uid).length) this.refresh(seat.uid,true);
  }
  webSocketClose(ws) { this.drop(ws); }
  webSocketError(ws) { this.drop(ws,1011); }
  alarm() { this.duels.expire(); this.duels.schedule(); }

  async webSocketMessage(ws, raw) {
    const seat = this.active(ws);
    if (!seat) return this.drop(ws,4001);
    const now = Date.now();
    if (now >= seat.window + 1000) { seat.window = now; seat.frames = seat.actions = 0; }
    if (typeof raw !== 'string' || raw.length > 512 || ++seat.frames > 32) return this.drop(ws,4008);
    ws.serializeAttachment(seat);
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.action !== 'string') return;
    if (m.action === 'ping' && Number.isFinite(m.stamp)) {
      this.send(ws,{type:'pong',stamp:m.stamp,now});
      return;
    }
    if (m.action === 'pose') return this.duels.pose(seat,m);
    if (!Number.isSafeInteger(m.n) || !m.data || typeof m.data !== 'object') return;
    const reply = {type:'reply', n:m.n};
    try {
      check(++seat.actions <= 8,'Počkej chvíli před další akcí.');
      ws.serializeAttachment(seat);
      this.duels.expire();
      reply.value = await this.action(ws,seat,m.action,m.data);
    } catch (e) {
      reply.error = e instanceof Refusal ? e.message : 'Akci se nepodařilo dokončit.';
    }
    if (this.active(ws)?.sid === seat.sid) this.send(ws,reply);
  }

  async action(ws,seat,action,data) {
    const {uid} = seat;
    // A room already supplies public peer IDs. Return just their public
    // usernames, with no email, presence, rider or friendship metadata.
    if (action==='roster') {
      const ids=data.uids;
      check(Array.isArray(ids) && ids.length<=10 && ids.every(peerId));
      if (!ids.length) return [];
      const slots=ids.map(()=>'?').join(',');
      return this.sql.exec('SELECT uid,username FROM handles WHERE uid IN ('+slots+')',...ids).toArray();
    }
    if (!['request','accept','decline','cancel','remove','best','invite','username','cancelEmail'].includes(action))
      return this.duels.action(ws,seat,action,data);
    if (['request','invite','best','username','cancelEmail'].includes(action)) {
      const now = Date.now();
      const row = this.first('SELECT * FROM throttle WHERE uid=?',uid);
      const current = row && row.reset > now;
      check(!current || row.count < 24, 'Příliš mnoho pokusů. Zkus to za minutu.');
      this.sql.exec('INSERT OR REPLACE INTO throttle VALUES(?,?,?)',uid,current ? row.reset : now+60000,current ? row.count+1 : 1);
    }
    if (action==='username') {
      const error=this.directory.claim(uid,data.username);
      check(!error,error);
      this.refresh(uid,'rename');
      return {};
    }
    if (action==='request' && seat.protocol!=='atc-social-v2' && typeof data.code==='string')
      data.query = data.code;
    let other = data.uid;
    if (action==='cancelEmail' || (action==='request' && data.query!==undefined)) {
      check(!other);
      check(typeof data.query==='string');
      const query=data.query.trim();
      if (action==='cancelEmail' || query.indexOf('@')>0) {
        const digest=await this.directory.digest(query);
        check(digest,'Zadej celou adresu Gmail použitou k přihlášení.');
        check(this.active(ws)?.sid===seat.sid);
        other=this.directory.byEmail(digest);
        if (other && other!==uid) {
          const pair=key(uid,other);
          if (action==='cancelEmail') {
            this.sql.exec('DELETE FROM links WHERE pair=? AND sender=? AND accepted IS NULL',pair,uid);
          } else if (this.links(uid).length<100 && this.links(other).length<100) {
            this.sql.exec('INSERT OR IGNORE INTO links VALUES(?,?,?,NULL)',pair,uid,other);
          }
          this.refresh(other);
        }
        return {privateRequest:true};
      }
      other=this.directory.byName(query.replace(/^@/,''));
    }
    check(peerId(other) && other !== uid && this.person(other),'Zkontroluj uživatelské jméno přítele.');
    const pair = key(uid,other);
    const link = this.first('SELECT * FROM links WHERE pair=?',pair);
    if (action === 'best' || action === 'invite') {
      check(link?.accepted);
      if (action === 'invite') return this.duels.invite(seat,other);
      const {best} = await this.env.RACES.getByName('dubina-v1').request('board',{rider:this.person(other).rider});
      check(this.active(ws)?.sid === seat.sid && this.friends(uid,other));
      return {best:best ? {id:best.id,name:best.name,ms:best.ms} : null};
    }
    if (action === 'request') {
      // A later explicit handle request must behave exactly like a new one
      // even if the same sender has already tried the matching email.
      if (link?.sender === uid && link.accepted === null) {
        this.sql.exec('UPDATE links SET accepted=0 WHERE pair=?',pair);
      } else {
        check(!link,'Žádost nebo přátelství už existuje.');
        check(this.links(uid).length < 100 && this.links(other).length < 100,'Seznam přátel je plný.');
        this.sql.exec('INSERT INTO links VALUES(?,?,?,0)',pair,uid,other);
      }
    } else if (action === 'accept') {
      check(link && !link.accepted && link.recipient === uid);
      this.sql.exec('UPDATE links SET accepted=1 WHERE pair=?',pair);
    } else {
      check(link && (link.accepted ? action === 'remove' :
        action === (link.sender === uid ? 'cancel' : 'decline')));
      this.sql.exec('DELETE FROM links WHERE pair=?',pair);
      this.duels.unlink(uid,other);
    }
    this.refresh(uid);
    this.refresh(other);
    return {};
  }
}
