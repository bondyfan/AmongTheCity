import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { WebSocket } from 'ws';
import { startWorker, client, sleep } from './helpers.js';

import { checkpoint } from '../src/checkpoints.js';

test('return points keep only valid ground coordinates', () => {
  const spot = { x: 100, y: 210, z: -120, h: 1 };
  assert.deepEqual(checkpoint({ ...spot, nm: 'ignored', veh: { k: 'car' } }), { ...spot, rg: 'cz' });
  for (const change of [{ rg:'mahe' }, { rg:'constructor' }, { rg:'be-liege' }, { x:Infinity },
    { z:NaN }, { y:null }, { h:'0' }, { noReturn:1 }, { veh:{ k:'heli' } }, { fly:{ pose:[0] } }])
    assert.equal(checkpoint({ ...spot, ...change }), null);
});

test('verified profiles survive restart, tickets are single-use and rooms are isolated', async testContext => {
  const keys = await generateKeyPair('RS256');
  const audience = 'atc-test.apps.googleusercontent.com';
  const vars = { GOOGLE_CLIENT_ID: audience, LOCAL_OAUTH_JWK: JSON.stringify(await exportJWK(keys.publicKey)),
    DEV_ACCOUNT_EMAIL: 'alpha@gmail.com', ADDITIONAL_DEV_ACCOUNT_EMAILS: 'second@gmail.com, THIRD@gmail.com, bravo@gmail.com',
    HEALTH_TTL_MS: '0', UPGRADES_PER_MIN: '1000' };
  let w = await startWorker(vars);
  const jwt = (sub, claims = {}) => new SignJWT({ sub, email_verified: true, email: sub + '@gmail.com', aud: audience,
    iss: 'https://accounts.google.com', exp: Math.floor(Date.now()/1000) + 600, ...claims })
    .setProtectedHeader({ alg: 'RS256' }).setIssuedAt().sign(keys.privateKey);
  const api = async (path, token, body = {}, status = 200) => {
    const res = await fetch(w.base + '/account/' + path, { method: 'POST', headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await res.text();
    assert.equal(res.status, status, path + ' ' + res.status + ' ' + (res.ok ? '' : text.slice(0,120)));
    return JSON.parse(text);
  };
  const url = world => w.base.replace('http:', 'ws:') + '/ws?world=' + world;
  const refuse = (world, ticket) => new Promise((resolve, reject) => {
    const ws = new WebSocket(url(world), ticket ? ['atc-v2', ticket] : []);
    ws.on('open', () => { ws.close(); reject(Error('unexpected admission')); });
    ws.on('unexpected-response', (_, r) => { r.resume(); resolve(r.statusCode); });
    ws.on('error', reject);
  });
  const join = async (session, world, version = 1) => {
    const { ticket, uid, devModeMs } = await api('join', session, { world, version, adminEnabled:world==='relaxed' });
    const c = client(url(world), { protocols: ['atc-v2', ticket] });
    await c.hello('spoof');
    const hello = await c.wait(m => m.t === 'welcome');
    assert.equal(hello.uid, uid);
    assert.equal(hello.realistic, world === 'realistic');
    assert.equal(hello.world, world);
    return { c, hello, ticket, devModeMs };
  };
  assert.equal((await w.health('')).rooms, 2);
  assert.equal(await refuse('relaxed'), 401);
  assert.equal(await refuse('other'), 400);
  await api('login', 'invalid', {}, 401);
  for (const claims of [{ aud: 'wrong' }, { iss: 'wrong' }, { exp: 1 }, { email_verified: false }, { email: 'x@example.org' }]) {
    await api('login', await jwt('test', claims), {}, claims.email || claims.email_verified === false ? 403 : 401);
  }
  await api('login', await jwt('alpha', { email_verified: false }), {}, 403);
  const login = async id => api('login', await jwt(id));
  const desktopUser = await login('desktop');
  const verifier = 'a'.repeat(64);
  const challenge = (await import('node:crypto')).createHash('sha256').update(verifier).digest('hex');
  const pair = () => api('desktop', desktopUser.session, { uid:desktopUser.uid, challenge });
  await api('desktop',desktopUser.session,{uid:desktopUser.uid,challenge:'bad'},422);
  const stale = await pair(), {code} = await pair();
  await api('exchange',stale.code,{verifier},401);
  await api('exchange',code,{verifier:'b'.repeat(64)},401);
  const pc = await api('exchange',code,{verifier});
  await api('exchange',code,{verifier},401);
  await api('profile',desktopUser.session,{},401);
  assert.equal((await api('profile',pc.session)).uid,desktopUser.uid);
  await api('character',pc.session,{name:'Hrac',look:'1-hg_owen-hg_owen'});
  const native = await join(pc.session,'realistic');
  assert.equal(native.hello.uid,desktopUser.uid);
  native.c.ws.close();
  const A = await login('alpha'), B = await login('bravo'), C = await login('charlie');
  assert.ok(A.devModeMs > 0 && A.devModeMs <= 12 * 3600000);
  assert.ok((await api('profile', A.session)).devModeMs > 0);
  assert.equal(C.devModeMs, undefined);
  assert.equal((await api('profile', C.session, { autoDev: true, email: vars.DEV_ACCOUNT_EMAIL })).devModeMs, undefined);
  await testContext.test('additional admins require an exact verified Google email', async () => {
    await api('login', await jwt('second', { email_verified: false }), {}, 403);
    const second = await login('second');
    assert.ok(second.devModeMs > 0);
    assert.ok((await api('profile', second.session)).devModeMs > 0);
    assert.ok((await login('third')).devModeMs > 0);
    assert.equal((await login('notsecond')).devModeMs, undefined);
    assert.equal((await login('second+other')).devModeMs, undefined);
    assert.ok(!JSON.stringify(second).includes('@'));
  });
  assert.ok(!JSON.stringify(A).includes('@'));
  const other = await api('login', await jwt('delta', { email: 'ALPHA@GMAIL.COM' }));
  assert.ok(other.devModeMs > 0);
  assert.equal((await login('delta')).devModeMs, undefined);
  await api('profile', other.session, {}, 401);
  assert.equal(A.character, null);
  const slot = 'atc-save';
  const save = { uid: A.uid, slot, revision: crypto.randomUUID(), base:null,
    state:{ v:3, point:'mission', savedAt:Date.now(), money:4521, stats:{km:7}, privateData:'ignored' } };
  await api('save', B.session, save, 409);
  await api('save', A.session, {...save, slot:'__proto__'}, 422);
  await api('save', A.session, {...save, state:{v:77}}, 422);
  await api('save', A.session, save);
  await api('save', A.session, save);
  await api('save', A.session, {...save, revision:crypto.randomUUID()},409);
  await api('save', A.session, {...save, slot:'atc-save-free',revision:crypto.randomUUID()});
  const free = (await api('profile',A.session)).saves['atc-save-free'];
  await api('save', A.session, {...save, slot:'atc-save-free', base:free.revision,revision:crypto.randomUUID(),state:null});
  const extra = 'atc-save-free-p-'+'d'.repeat(32);
  const named = {...save,slot:extra,revision:crypto.randomUUID(),
    state:{...save.state,freeCharacter:{name:'Božena Černá',realistic:false,bag:{voda:3}}}};
  await api('save', A.session, {...save,slot:extra},422);
  await api('save', A.session, {...named,slot:extra+':pending'},422);
  await api('save', A.session, named);
  await api('save', A.session, {...named,revision:crypto.randomUUID()},409);
  assert.equal((await api('profile',A.session)).character,null);
  assert.deepEqual((await api('profile',B.session)).saves,{});
  await api('join', A.session, { world: 'relaxed' }, 409);
  for (const [name, look] of [['  ', '1-m01-m01'], ['Petr', '1-bad-bad']]) {
    await api('character', A.session, { name, look }, 422);
  }
  for (const [s, name] of [[A, 'Matěj'], [B, 'Pavel'], [C, 'Jana']]) {
    await api('character', s.session, { name, look: '1-m01-m01' });
  }
  const look='1-m01-m01';
  await testContext.test('Frank can be reused after deletion without reviving regional saves or stealing a live name', async () => {
    const owner=await login('reuse'), peer=await login('reuse-peer');
    const {uid,session}=owner;
    const primary='atc-save-free-p-'+'1'.repeat(32);
    const other='atc-save-free-p-'+'2'.repeat(32);
    const solo=(slot,name='Frank')=>({uid,slot,base:null,revision:crypto.randomUUID(),
      state:{...save.state,freeCharacter:{name,realistic:true}}});
    const clear=row=>api('save',session,{uid,slot:row.slot,base:row.revision,revision:crypto.randomUUID(),state:null});
    const mp={uid,name:'Frank',look:'1-hg_owen-hg_owen'};
    const main=solo(primary), regional=solo(primary+'-us-cape'), untouched=solo(other+'-be-liege','Bára');
    for (const row of [main,regional,untouched]) await api('save',session,row);
    const before=(await api('profile',session)).saves;
    await clear(main);
    const replacement=solo('atc-save-free-p-'+'3'.repeat(32));
    await api('save',session,replacement);
    const after=(await api('profile',session)).saves;
    assert.deepEqual(after[untouched.slot],before[untouched.slot]);
    assert.ok(!after[regional.slot]?.state);
    await api('save',session,{...regional,base:regional.revision,revision:crypto.randomUUID()},409);
    await api('save',session,solo(primary+'-be-liege'),409);
    assert.equal((await api('character',session,mp)).character.version,1);
    const both=await api('profile',session);
    assert.equal(both.saves[replacement.slot].state.freeCharacter.name,'Frank');
    assert.equal(both.character.name,'Frank');
    assert.deepEqual(await api('save',session,solo(other,'FRANK'),409),{error:'name_taken',mode:'solo'});
    await clear(replacement);
    assert.equal((await api('profile',session)).character.name,'Frank');
    await api('character',session,{uid,remove:true,version:1});
    assert.equal((await api('character',session,mp)).character.version,2);
    const separate=solo(other,'Frank');
    await api('save',session,separate);
    assert.deepEqual(await api('character',peer.session,{name:'FRANK',look},409),{error:'name_taken'});
    await api('character',session,{uid,remove:true,version:2});
    assert.equal((await api('profile',session)).saves[other].state.freeCharacter.name,'Frank');
    await api('character',peer.session,{name:'Frank',look});
    await clear(separate);
    const legacy=solo('atc-save-free'), same=solo('atc-save-free-be-liege'), different=solo('atc-save-free-us-cape','Ema');
    for (const row of [legacy,same,different]) await api('save',session,row);
    await clear(legacy);
    await api('save',session,solo('atc-save-free-p-'+'4'.repeat(32)));
    const final=(await api('profile',session)).saves;
    assert.ok(!final[same.slot]?.state);
    assert.equal(final[different.slot].state.freeCharacter.name,'Ema');
    assert.equal((await api('character',session,{...mp,name:'Ema'})).character.name,'Ema');
  });
  for (const name of ['MATĚJ','Matěj'.normalize('NFD'),'Ma\u200dtěj']) {
    const conflict=await api('character',B.session,{name,look,version:1},409);
    assert.deepEqual(conflict,{error:'name_taken'});
  }
  assert.equal((await api('profile',B.session)).character.name,'Pavel');
  await testContext.test('single player and multiplayer names are independent in both directions',async()=>{
    const slot='atc-save-free-p-'+'c'.repeat(32);
    const row={...named,slot,revision:crypto.randomUUID(),
      state:{...named.state,freeCharacter:{name:'matěj',realistic:false}}};
    await api('save',A.session,row);
    const profile=await api('profile',A.session);
    assert.equal(profile.saves[slot].state.freeCharacter.name,'matěj');
    assert.equal(profile.character.name,'Matěj');
    const duplicate={...row,slot:'atc-save-free-p-'+'b'.repeat(32),revision:crypto.randomUUID()};
    assert.deepEqual(await api('save',A.session,duplicate,409),{error:'name_taken',mode:'solo'});
    const owner=await login('rename');
    await api('save',owner.session,{...named,uid:owner.uid});
    await api('character',owner.session,{name:'Běla',look});
    const renamed=await api('character',owner.session,{name:'božena černá',look,version:1});
    assert.equal(renamed.character.name,'božena černá');
    assert.deepEqual(await api('character',B.session,{name:'Božena Černá',look,version:1},409),{error:'name_taken'});
  });
  // A single SocialHub arbitrates even simultaneous requests by different accounts.
  const racers=await Promise.all([login('nick1'),login('nick2')]);
  const attempt=(p,name)=>fetch(w.base+'/account/character',{method:'POST',
    headers:{Authorization:'Bearer '+p.session,'Content-Type':'application/json'},body:JSON.stringify({name,look})});
  const replies=await Promise.all(racers.map((p,i)=>attempt(p,i?'Marek  K':'MAREK K')));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const winner=racers[replies.findIndex(r=>r.ok)], otherPlayer=racers.find(p=>p!==winner);
  await api('character',winner.session,{name:'Volný',look,version:1});
  await api('character',otherPlayer.session,{name:'Marek K',look});
  await api('delete',winner.session,{},409);
  await api('delete',winner.session,{uid:winner.uid});
  await api('character',otherPlayer.session,{name:'Volný',look,version:1});
  await api('logout',otherPlayer.session,{});
  await api('character',B.session,{name:'Volný',look,version:1},409);
  for (const [user, adminEnabled] of [[A,false], [A,undefined], [C,true]]) {
    const denied = await api('join', user.session, {world:'relaxed',version:1,adminEnabled,autoDev:true,premium:true}, 403);
    assert.deepEqual(denied, {error:'premium_required'});
  }
  const a = await join(A.session, 'relaxed');
  assert.ok(a.devModeMs > 0);
  assert.ok(!JSON.stringify(a.hello).includes('devModeMs'));
  assert.equal(await refuse('relaxed', a.ticket), 401);
  const t = await api('join', B.session, { world: 'relaxed', version: 1, adminEnabled:true });
  assert.equal(await refuse('realistic', t.ticket), 401);
  const b = await join(B.session, 'relaxed'), c = await join(C.session, 'realistic');
  assert.equal(c.devModeMs, undefined);
  assert.deepEqual(b.hello.peers, [a.hello.uid]);
  assert.deepEqual(c.hello.peers, []);
  await fetch(w.base + '/__test/forget?world=relaxed', { method: 'POST' });
  a.c.send({ t: 'state', state: { x: 42, z: 1, ap: '1-f01-f01', nm: 'Fake' } });
  const packet = await b.c.wait(m => m.t === 'state');
  assert.equal(packet.state.joined, a.hello.joined);
  assert.equal(packet.state.nm, 'Matěj');
  assert.equal(packet.state.ap, '1-m01-m01');
  assert.equal(packet.from, a.hello.uid);
  assert.ok(!JSON.stringify(packet).includes('gmail'));
  await sleep(150);
  assert.equal(c.c.msgs.filter(m => m.t === 'state').length, 0);
  // Only clients in the same world, region and near the street can receive it.
  const pose = (x,rg) => b.c.send({t:'state', state:{x,z:1,rg}});
  const frame = i => a.c.send({t:'event',ev:{type:'street',from:'spoof',rows:[],time:i}});
  pose(45, 'sc-mahe');
  await a.c.wait(m=>m.t==='state' && m.state.rg==='sc-mahe');
  frame(1);
  await sleep(175);
  pose(6000);
  await a.c.wait(m=>m.t==='state' && m.state.x===6000);
  frame(2);
  await sleep(175);
  pose(44);
  await a.c.wait(m=>m.t==='state' && m.state.x===44);
  frame(3);
  assert.equal((await b.c.wait(m=>m.ev?.time===3)).ev.from,a.hello.uid);
  assert.ok(!b.c.msgs.some(m=>m.ev?.type==='street' && m.ev.time!==3));
  assert.ok(!c.c.msgs.some(m=>m.ev?.type==='street'));
  const initial = { x:120, z:-65, h:0.72, y:211 };
  const end = { rg:'be-liege', x:2709, z:-146100, y:66, h:1.75 };
  a.c.send({t:'state', state:initial});
  await b.c.wait(m => m.state?.x === initial.x);
  const saved = async (session, world, x) => {
    for (let n=0; n<50; n++) {
      const { positions } = await api('profile',session);
      if (positions[world]?.x === x) return positions[world];
      await sleep(50);
    }
    assert.fail('expected a persisted point in ' + world);
  };
  assert.equal((await saved(A.session,'relaxed',initial.x)).rg, 'cz');
  assert.deepEqual((await api('profile',B.session)).positions, {});
  a.c.send({t:'state', state:end});
  const received = await b.c.wait(m => m.state?.x === end.x);
  assert.ok(!/profile|visit|positions/.test(JSON.stringify(received)));
  a.c.send({t:'state', state:{...end,x:3000,veh:{k:'jet'}}});
  await b.c.wait(m => m.state?.x === 3000);
  await fetch(w.base + '/__test/forget?world=relaxed', { method:'POST' });
  for (const x of [a, b, c]) x.c.ws.close();
  const finalPoint = await saved(A.session,'relaxed',end.x);
  assert.deepEqual(finalPoint, { ...end, at: finalPoint.at });
  assert.ok(finalPoint.at > 0);
  const legacyOwner=await login('legacy-reuse');
  const root='atc-save-free-p-'+'5'.repeat(32);
  for (const slot of [root,root+'-be-liege']) {
    await api('save',legacyOwner.session,{...save,slot,uid:legacyOwner.uid,revision:crypto.randomUUID(),
      state:{...save.state,freeCharacter:{name:'LegacyFrank',realistic:true}}});
  }
  await api('character',legacyOwner.session,{name:'OldFrank',look});
  await w.stop();
  // Only the fresh temporary Wrangler fixture. Reproduce a deletion made
  // before regional retirement, with a stale social claim and no character.
  let seeded=false;
  for (const file of readdirSync(w.dir,{recursive:true}).filter(path=>path.endsWith('.sqlite'))) {
    const db=new DatabaseSync(joinPath(w.dir,file));
    try {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='profile'").get() ||
          !db.prepare("SELECT 1 FROM profile WHERE json_extract(data,'$.uid')=?").get(legacyOwner.uid)) continue;
      db.exec('DROP VIEW live_saves; DROP TABLE retired_regions;');
      db.prepare('UPDATE saves SET data=NULL WHERE slot=?').run(root);
      db.exec("UPDATE profile SET data=json_set(data,'$.character',NULL)");
      seeded=true;
      break;
    } finally { db.close(); }
  }
  assert.ok(seeded);
  w = await startWorker(vars, { persist: w.dir });
  await testContext.test('legacy regional snapshots and stale claims are reconciled on the owning login', async () => {
    const peer=await login('migration-peer');
    await api('character',peer.session,{name:'OldFrank',look},409);
    const owner=await login('legacy-reuse');
    assert.equal(owner.saves[root+'-be-liege'].state,null);
    assert.equal(owner.character,null);
    await api('character',peer.session,{name:'OldFrank',look});
    await api('character',owner.session,{name:'LegacyFrank',look});
  });
  const again = await login('alpha');
  assert.equal(again.saves[slot].state.money,4521);
  assert.deepEqual(again.saves[extra].state.freeCharacter,named.state.freeCharacter);
  assert.equal(again.saves[slot].state.privateData,undefined);
  assert.equal(again.saves['atc-save-free'].state,null);
  assert.equal(again.character.name, 'Matěj');
  assert.equal(again.character.look, '1-m01-m01');
  assert.deepEqual(again.positions, { relaxed: finalPoint });
  assert.equal((await api('join',again.session,{world:'realistic',version:1})).position,null);
  assert.deepEqual((await api('join',again.session,{world:'relaxed',version:1,adminEnabled:true})).position,finalPoint);
  await api('profile', A.session, {}, 401);
  await api('character', again.session, { name: 'X', look: '1-m03-m03', version: 0 }, 409);
  const d = await join(again.session, 'realistic');
  assert.equal(d.hello.uid, a.hello.uid);
  d.c.send({t:'state',state:initial});
  await saved(again.session,'realistic',initial.x);
  assert.deepEqual((await api('profile',again.session)).positions.relaxed,finalPoint);

  // Removing just the multiplayer character preserves both the account and
  // social graph. A friend sees the account handle until a new name is set.
  const social = async user => {
    const { ticket } = await api('profile',user.session,{social:true,uid:user.uid});
    const tab = client(w.base.replace('http:', 'ws:') + '/social', { protocols:['atc-social-v2',ticket] });
    await tab.wait(m => m.type === 'state');
    return tab;
  };
  const me = await social(again), friend = await social(B);
  me.send({n:1,action:'username',data:{username:'Mates_123'}});
  await me.wait(m => m.state?.username === 'Mates_123');
  me.send({n:2,action:'request',data:{uid:B.uid}});
  await friend.wait(m => m.state?.incoming[0]?.uid === again.uid);
  friend.send({n:1,action:'accept',data:{uid:again.uid}});
  await friend.wait(m => m.state?.friends[0]?.name === 'Matěj');
  const remove = {remove:true,uid:again.uid,version:1};
  await api('character',again.session,{...remove,uid:B.uid},409);
  await api('character',again.session,{...remove,uid:undefined},409);
  await api('character',again.session,{...remove,version:0},409);
  assert.deepEqual((await api('profile',again.session)).character,again.character);
  const unused = await api('join',again.session,{world:'relaxed',version:1,adminEnabled:true});
  assert.deepEqual(await api('character',again.session,remove),{character:null,positions:{}});
  const cleared = await api('profile',again.session);
  assert.equal(cleared.uid,again.uid);
  assert.ok(cleared.devModeMs > 0);
  assert.equal(cleared.character,null);
  assert.deepEqual(cleared.positions,{});
  assert.deepEqual(cleared.saves,again.saves);
  const fallback = await friend.wait(m => m.state?.friends[0]?.name === 'Mates_123');
  assert.equal(fallback.state.friends[0].uid,again.uid);
  assert.equal(fallback.state.friends[0].username,'Mates_123');
  await api('character',again.session,remove,409);
  await api('character',again.session,again.character,409);
  await api('character',B.session,{name:'MATĚJ',look,version:1});
  const replacement = await api('character',again.session,{name:'Dalibor',look});
  assert.equal(replacement.character.version,2);
  await api('character',again.session,remove,409);
  await api('character',again.session,{name:'Stará karta',look,version:1},409);
  await api('join',again.session,{world:'relaxed',version:1},409);
  assert.equal(await refuse('relaxed',unused.ticket),401);
  await friend.wait(m => m.state?.friends[0]?.name === 'Dalibor' && m.state.friends[0].username === 'Mates_123');
  // A live socket cannot keep the released name or repopulate the new profile.
  assert.equal(await d.c.waitClose(),4001);
  me.ws.close();
  friend.ws.close();
  assert.deepEqual((await api('profile',again.session)).positions,{});
  await api('logout', again.session);
  await api('profile', again.session, {}, 401);
  const last = await login('alpha');
  assert.deepEqual(last.character,replacement.character);
  assert.deepEqual(last.positions,{});
  assert.deepEqual(last.saves,again.saves);
  await api('delete', last.session, {}, 409);
  await api('delete', last.session, {uid:last.uid});
  await api('profile', last.session, {}, 401);
  const reset = await login('alpha');
  assert.equal(reset.character, null);
  assert.deepEqual(reset.saves, {});
  assert.deepEqual(reset.positions, {});
});
