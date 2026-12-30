import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { bindPremiumAccount } from '../js/premium/access.js';
import { install } from '../js/premium/routes/install.js';
import {
  DEFAULT_RULES, bindRoutes, listRoutes, openChallenges, openRoutes, registerChallenges,
  removeRoute, saveRoute, validateRoute,
} from '../js/premium/routes/model.js';
import { gap, lengthOf, pointsError } from '../js/premium/routes/validation.js';
import { snapRoad } from '../js/premium/routes/roads.js';
import { readChallenge } from '../js/premium/challenges/protocol.js';
import { createChallengeServer } from '../js/premium/challenges/server.js';
import { challengeClient } from '../js/premium/challenges/client.js';
import { worldMatches } from '../js/premium/challenges/session.js';
import { matchesCar } from '../js/premium/challenges/race.js';

const route = {
  v:1, id:'od_nadrazi-1', region:'cz', name:'Okruh u nádraží',
  points:[{x:12,z:-155},{x:12,z:-195},{x:42,z:-155},{x:12,z:-155}],
  rules:{ ...DEFAULT_RULES },
};
const ctx = { profileKey:() => 'one', regionId:() => 'cz', account:() => ({uid:'test-user'}) };

test('wire format, loop, start and finish without intermediates, no shared references', () => {
  const clean = validateRoute({...route, name:'  Okruh u nádraží  '});
  assert.deepEqual(clean, route);
  assert.equal(lengthOf(clean.points),120);
  clean.points[0].x = 0;
  clean.rules.police = false;
  assert.equal(route.points[0].x,12);
  assert.equal(route.rules.police,true);
  const sprint = { ...route,points:[{x:0,z:0},{x:0,z:30}] };
  assert.deepEqual(validateRoute(sprint),sprint);
  assert.equal(pointsError(sprint.points.slice(0,1),'cz',true),'');
  const mahe = { ...route,region:'mahe',points:[{x:0,z:-100000},{x:30,z:-100000}] };
  assert.deepEqual(validateRoute(mahe),mahe);
  assert.equal(validateRoute({ ...mahe,points:route.points }),null);
  const prague = { ...route,points:[{x:-95668,z:-6192},{x:-95765,z:-6136}] };
  assert.deepEqual(validateRoute(prague),prague);
});

test('reject malformed, ambiguous or unsafe payloads from shared links', () => {
  const bad = [null, [], 7, 'x', { ...route, get name() { throw Error('bad'); } }];
  for (const field of [{v:2},{id:'/'},{id:'a'.repeat(65)},{id:37},{name:' '},{name:'\u202ed'},{name:'<b>1</b>'},
    {name:'a'.repeat(49)},{region:'constructor'},{region:'not-a-map'},{owner:'other'},{rules:{}},{points:null},
    {points:[]},{points:[route.points[0]]},{points:new Array(5)},
    {points:Array.from({length:33},(_,i) => ({x:200*i,z:0}))},
    ...[Infinity,NaN,'40',40e12,null,1].map(x => ({points:[{x:0,z:0},{x,z:0}]})),
    ...[{car:'unknown'},{car:'__proto__'},{weather:'street'},{hour:-1},{hour:2.4},{hour:24},
      {hour:'12'},{traffic:1},{police:0},{mod:true}].map(r => ({rules:{...route.rules,...r}}))]) {
    bad.push({...route,...field});
  }
  for (const input of bad) assert.equal(validateRoute(input), null);
});

test('nearest drivable way across chunk boundaries, no footway or distant target', () => {
  const pavement = {d:0,p:[[117,55],[117,60]]};
  const road = {d:1,n:'Most',p:[[121,0],[121,120]]};
  const city = {chunkIndex:new Map([['0,0',{roads:[pavement]}],['1,0',{roads:[road]}]])};
  assert.deepEqual(snapRoad(city,{x:117,z:56}),{x:121,z:56,street:'Most'});
  assert.equal(snapRoad(city,{x:70,z:56}),null);
  assert.equal(snapRoad({roads:[pavement]}, {x:117,z:56}),null);
});

test('Pardubice road data can produce an ordered, accepted challenge', () => {
  const bytes = readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url));
  const city = decodeMap(gunzipSync(bytes));
  const points = [];
  for (const r of city.roads) {
    if (r.d !== 1) continue;
    const [x,z] = r.p[0];
    const hit = snapRoad(city,{x:x+.5,z:z+.5});
    if (hit && (!points.length || gap(points.at(-1),hit) >= 30)) points.push({x:hit.x,z:hit.z});
    if (points.length === 4) break;
  }
  assert.equal(points.length,4);
  const course = {...route,points,rules:{car:'fabia',weather:'rain',hour:0,traffic:false,police:false}};
  const challenge = readChallenge({ v:1,id:crypto.randomUUID(),route:course,ghost:null });
  assert.deepEqual(challenge.route,course);
  assert.ok(matchesCar(course,'fabia'));
  assert.ok(!matchesCar(course,'octavia'));
  assert.ok(!worldMatches(course,null));
  assert.ok(worldMatches(course,{region:'cz',settings:{...course.rules}}));
  assert.ok(worldMatches(route,null));
});

test('active profile, account and region isolation, expiry, Free inbox and immutable stored routes', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const store = new Map();
  const storage = {getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v)};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  t.after(async () => {
    await bindPremiumAccount(null,false);
    if (old) Object.defineProperty(globalThis,'localStorage',old);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis,'fetch',async url => {
    assert.equal(url,'/account/premium/status');
    return Response.json({uid:'test-user',mode:'test',active:true,plan:'monthly',
      serverTime:Date.now(),expiresAt:Date.now()+60000});
  });
  let profile = 'one', region = 'cz', uid = 'test-user', handed;
  const host = {profileKey:()=>profile,regionId:()=>region,account:()=>({uid})};
  const session = bindRoutes(host,()=>true);
  const off = registerChallenges(course => { handed = course; return true; });
  t.after(() => { off(); session.dispose(); });
  assert.ok(openRoutes());
  assert.equal(saveRoute(session,route),null);
  assert.ok(openChallenges(session));
  assert.equal(handed,null);
  await bindPremiumAccount(uid,true);
  assert.deepEqual(saveRoute(session,route),route);
  assert.equal(saveRoute(session,{...route,name:'Jiná'}),null);
  assert.equal(openChallenges(session,{...route,name:'Jiná'}),false);
  assert.equal(handed,null);
  assert.ok(openChallenges(session,route));
  assert.deepEqual(handed,route);
  handed.points[1].x = -1;
  listRoutes()[0].rules.traffic = false;
  assert.deepEqual(listRoutes(),[route]);
  profile = 'two';
  assert.deepEqual(listRoutes(),[]);
  assert.equal(saveRoute(session,route),null);
  profile = 'one';
  uid = 'other';
  assert.deepEqual(listRoutes(),[]);
  assert.equal(openChallenges(session,route),false);
  uid = 'test-user';
  region = 'mahe';
  assert.deepEqual(listRoutes(),[]);
  assert.equal(removeRoute(session,route),false);
  region = 'cz';
  await bindPremiumAccount(null,false);
  assert.deepEqual(listRoutes(),[route]);
  assert.equal(saveRoute(session,{...route,id:'after'}),null);
  assert.equal(openChallenges(session,route),false);
  assert.ok(openChallenges(session));
  assert.equal(removeRoute(session,{...route,name:'stale'}),false);
  assert.ok(removeRoute(session,route));
  assert.deepEqual(listRoutes(),[]);
  await bindPremiumAccount(uid,true);
  store.set(session.key,'broken');
  assert.equal(saveRoute(session,route),null);
  assert.equal(store.get(session.key),'broken');
  store.set(session.key,JSON.stringify([{v:2},route]));
  assert.deepEqual(listRoutes(),[route]);
  storage.setItem = () => { throw Error('quota'); };
  assert.equal(saveRoute(session,{...route,id:'copy'}),null);
  assert.deepEqual(listRoutes(),[route]);
  off();
  assert.equal(openChallenges(session),false);
  session.dispose();
  assert.equal(openRoutes(),false);
  assert.deepEqual(listRoutes(),[]);
});

test('local challenge adapter lets Free read a validated course but refuses new Free shares', async () => {
  const origin = 'http://localhost:5180', uid = 'p' + '1'.repeat(32);
  let active = true;
  const server = createChallengeServer({
    authenticate:async () => uid,
    env:{PREMIUM_ACCOUNTS:{getByName:() => ({
      status:async () => ({uid,mode:'test',active,plan:'monthly',expiresAt:Date.now()+60000}),
    })}},
  });
  const client = challengeClient(null,(path,init) => server(new Request(origin+path,{
    ...init, headers:{...init.headers,origin},
  })));
  const id = await client.create(uid,validateRoute(route),null);
  active = false;
  assert.deepEqual((await client.read(id)).route,route);
  await assert.rejects(client.create(uid,route,null),/oprávnění/);
});

test('one phone icon, late disposals cannot unregister another world', () => {
  const apps = new Set();
  const launch = () => install({...ctx,phoneHome:{registerApp(app) { apps.add(app); return () => apps.delete(app); }}});
  const first = launch();
  assert.equal(apps.size,1);
  assert.equal([...apps][0].id,'routes');
  const second = launch();
  first.dispose();
  assert.equal(apps.size,1);
  second.dispose();
  assert.equal(apps.size,0);
  assert.equal(openRoutes(),false);
});
