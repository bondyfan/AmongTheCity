// The public handle belongs to the account, independently of race names and
// character slots. All claims are synchronous in the single social object.
const fold = name => name.normalize('NFKC').toLowerCase();
const valid = /^[\p{L}\p{N}][\p{L}\p{N}._-]{2,19}$/u;
const verifiedDomain = /^[^@\s]+@(?:gmail|googlemail)\.com$/i;
const encode = value => new TextEncoder().encode(value);

export class Directory {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS handles(
      uid TEXT PRIMARY KEY, username TEXT NOT NULL, folded TEXT NOT NULL UNIQUE,
      custom INTEGER NOT NULL, lookup TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS directory_key(id INTEGER PRIMARY KEY, value BLOB NOT NULL)`);
    if (!this.first('SELECT id FROM directory_key WHERE id=1')) {
      sql.exec('INSERT INTO directory_key VALUES(1,?)',crypto.getRandomValues(new Uint8Array(32)).buffer);
      // Existing links and race owners stay keyed by uid. Disambiguate old
      // nicknames in a stable order without touching anyone's saved character.
      const legacy = sql.exec('SELECT uid,name FROM people ORDER BY rowid').toArray();
      for (const {uid,name} of legacy) this.suggest(uid,name);
    }
  }
  first(q,...args) { return this.sql.exec(q,...args).toArray()[0]; }
  byName(value) {
    return this.first('SELECT uid FROM handles WHERE folded=?',fold(value))?.uid;
  }
  suggest(uid,name) {
    const current = this.first('SELECT custom FROM handles WHERE uid=?',uid);
    if (current?.custom) return;
    let base=(name || '').normalize('NFKC').replace(/\s+/gu,'_').replace(/[^\p{L}\p{N}._-]/gu,'').slice(0,14);
    if (!valid.test(base)) base='Jezdec'+(10000+Math.floor(Math.random()*90000));
    let username=base;
    for (let n=2; ; n++) {
      const holder=this.byName(username);
      if (!holder || holder===uid) break;
      username=base+n;
    }
    this.sql.exec(`INSERT INTO handles(uid,username,folded,custom) VALUES(?,?,?,0)
      ON CONFLICT(uid) DO UPDATE SET username=excluded.username,folded=excluded.folded`,
      uid,username,fold(username));
  }
  claim(uid,raw) {
    const username=typeof raw==='string' ? raw.trim().normalize('NFKC') : '';
    if (!valid.test(username)) return 'Použij 3 až 20 znaků. Začni písmenem nebo číslicí. Povolena je i tečka, pomlčka a podtržítko.';
    const other=this.byName(username);
    if (other && other!==uid) return 'Tohle jméno už někdo používá. Zkus jiné.';
    this.sql.exec('UPDATE handles SET username=?,folded=?,custom=1 WHERE uid=?',username,fold(username),uid);
  }
  // The key stays private to this object. No address or matching value is
  // included in a profile, socket attachment, ticket, reply or public name.
  async digest(email) {
    if (typeof email!=='string' || email.length>254 || !verifiedDomain.test(email)) return null;
    this.key ??= crypto.subtle.importKey('raw',this.first('SELECT value FROM directory_key WHERE id=1').value,
      {name:'HMAC',hash:'SHA-256'},false,['sign']);
    const bytes=await crypto.subtle.sign('HMAC',await this.key,encode(email.toLowerCase()));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  bind(uid,lookup) {
    this.sql.exec('UPDATE handles SET lookup=NULL WHERE lookup=? AND uid!=?',lookup,uid);
    this.sql.exec('UPDATE handles SET lookup=? WHERE uid=?',lookup,uid);
  }
  byEmail(lookup) {
    return this.first('SELECT uid FROM handles WHERE lookup=?',lookup)?.uid;
  }
}
