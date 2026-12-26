import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { readMap } = await import('../js/mapcodec.js');
const { climate, sampleClimate } = await import('../js/climate.js');
const { region } = await import('../js/regions.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { trailShare } = await import('../js/pedestrian-forest.js');
const { StreetRoom, streetFrame, readStreet } = await import('../js/streetroom.js');
const { WORLD } = await import('../js/worldsettings.js');
installDummies();

const centre = { x: 60, z: 60 };
const noon = 90;
const rect = (x, z, w, h) => [[x,z], [x+w,z], [x+w,z+h], [x,z+h]];
const wood = { t: 'wood', o: rect(-120,-120,600,360) };
const strip = (z, t = 'track', x = 1, end = 119) => ({ t, w: 2, d: 0, p: [[x,z],[end,z]] });
const rows = (t, n = 11) => Array.from({ length: n }, (_, i) => strip(10 + 10*i, t));
const weather = (season = 'summer', weather = 'clear') => {
  Object.assign(climate, sampleClimate(Date.UTC(2026,6,6,10), region(), { season, weather }));
};
test.afterEach(() => weather());

function simulation(t, roads, green = [wood], options = {}) {
  let load;
  const buildings = Array.from({ length: options.houses ?? 0 }, (_, i) =>
    ({ h: 5, _id: 1000+i, o: rect(3+i*8,1,6,3) }));
  const cell = { roads, green, buildings, venues: [] };
  const city = {
    roads, chunkIndex: new Map([['0,0',cell]]),
    onTileLoaded(cb) { load = cb; },
  };
  for (const [i,r] of roads.entries()) r._id = i+1;
  if (options.reverse) roads.reverse();
  for (const key of options.keys ?? []) city.chunkIndex.set(key, cell);
  const sys = new Pedestrians(new Scene(),city);
  sys.max = WORLD.peds;
  sys.rhythm = false;
  sys.street = new StreetRoom();
  sys.clock = () => noon;
  sys.changeGreen = green => {
    cell.green = green;
    load({ roads: [], cells: new Set(city.chunkIndex.keys()) });
  };
  t.after(() => {
    while (sys.peds.length) sys._drop(sys.peds.length - 1);
    sys.batches.dispose();
  });
  return sys;
}

function tick(sys, time = noon, pos = centre) {
  sys.clock = () => time;
  sys.update(0.25, pos);
}

test('Mikulovice, both dirt tracks and the parallel path on the Czech map pass through woods', async t => {
  const url = new URL('../public/data/regions/cz/tiles/0_0.atc', import.meta.url);
  const data = await readMap(new Response(readFileSync(url)),url.href);
  const roads = data.roads.filter(r => ['path','track'].includes(r.t) && r.s === 'dirt' &&
    r.p.some(([x,z]) => Math.hypot(x-2314,z-4139) < 110));
  assert.equal(roads.length, 3);
  const keys = [];
  for (let i=17; i<=19; i++) for (let j=33; j<=35; j++) keys.push(i+','+j);
  const sys = simulation(t, roads, data.green, { keys });
  for (const r of roads) assert.ok(sys.forest.uses(r,0,r._plen), JSON.stringify(r.p[0]));
});

test('actual walking intervals, adjoining woods, holes, parks, pavements and ordinary town paths', t => {
  const forest = { t:'forest', o:rect(52,0,68,120), i:[rect(60,40,50,36)] };
  const sys = simulation(t, [strip(25,'footway'),strip(55),strip(90,'footway'),strip(98,'pedestrian')],
    [forest, {t:'park',o:rect(55,80,65,20)}]);
  const [a,b,c,d] = sys.paths;
  assert.equal(sys.forest.uses(a,0,39),false);
  assert.equal(sys.forest.uses(a,62,107),true);
  assert.equal(sys.forest.uses(b,67,98),false);
  assert.equal(sys.forest.uses(c,65,102),false);
  assert.equal(sys.forest.uses(d,0,118),false);
  sys.changeGreen([{t:'wood',o:rect(0,0,120,21)}, {t:'wood',o:rect(0,29,120,91)}]);
  assert.equal(sys.forest.uses(a,0,110),true);
  const street = { ...strip(50,'residential'), d:1, w:7 };
  const urban = simulation(t,[strip(56,'footway'),street]);
  assert.equal(urban.forest.uses(urban.paths[0],0,118),false);
  const built = simulation(t,[strip(63,'path')],[wood],{houses:10});
  assert.equal(built.forest.uses(built.paths[0],0,118),false);
});

test('only rural dirt approaches inherit nearby woodland, even across a map cell boundary', t => {
  const edge = { t:'wood', o:rect(0,128,120,110) };
  const sys = simulation(t,[strip(65),strip(10),strip(70,'footway'),{...strip(75,'path'),s:'asphalt'}],
    [edge],{keys:['0,1']});
  assert.deepEqual(sys.paths.map(r=>sys.forest.uses(r,0,r._plen)),[true,false,false,false]);
  sys.changeGreen([edge,{t:'park',o:rect(0,0,120,120)}]);
  assert.ok(sys.paths.every(r=>!sys.forest.uses(r,0,r._plen)));
});

test('travellers turning in from another cell are thinned once with their companions, without rerouting', t => {
  const ways = () => rows('path',9).flatMap((r,i) => {
    const z = r.p[0][1];
    return [strip(z,'footway',145,255),strip(z,'track',255,357),
      { t:'path', p:[[255,z],[345,z+4+i]] }];
  });
  const keys = ['1,0','2,0','3,0'];
  const original = simulation(t,ways(),[],{keys});
  const limited = simulation(t,ways(),[{t:'wood',o:rect(264,0,130,120)}],{keys});
  const incoming = s => s.ci === 0 && s.steps.length > 1;
  let n = 0, kept = 0, pairs = 0;
  for (let day=0; day<36; day++) {
    const time = noon+day*1440;
    for (const sys of [original,limited]) {
      sys._pool.clear();
      sys._densK = 1.75;
      sys._scanCells(time,240,60);
      sys._scanCells(time,240,60);
    }
    for (const s of original._pool.values()) {
      const actual = limited._pool.get(s.key);
      if (incoming(s)) {
        n++;
        if (actual) kept++;
        const mate = s.ci+','+s.cj+'/'+(s.k+1);
        if (s.pair === 1 && original._pool.has(mate)) {
          pairs++;
          assert.equal(!!actual,limited._pool.has(mate));
        }
      }
      if (actual) assert.deepEqual(actual.steps.map(st=>st.r.p),s.steps.map(st=>st.r.p));
    }
  }
  assert.ok(n > 200 && pairs > 10);
  assert.ok(kept/n > 0.1 && kept/n <= 1/3, kept+'/'+n);
});

test('rain or winter separately leave at most rare walkers, including short walking parties', t => {
  const pop = (season,sky,green) => {
    weather(season,sky);
    const sys = simulation(t, rows('footway'), green, {houses:2});
    tick(sys);
    tick(sys,noon+0.25);
    return sys.peds.map(p=>p.sch.key).sort();
  };
  const all = pop('summer','clear',[]);
  assert.ok(all.some(k=>k.startsWith('w')) && all.some(k=>!k.startsWith('w')));
  const fair = pop('summer','clear',[wood]);
  assert.ok(fair.length && fair.length <= all.length/3, fair.length+'/'+all.length);
  for (const [season,sky] of [['summer','rain'],['winter','clear'],['winter','rain'],['winter','snow']]) {
    const sparse = pop(season,sky,[wood]);
    assert.ok(trailShare() <= 0.01 && sparse.length <= 2);
    assert.ok(sparse.every(k=>fair.includes(k)));
    assert.deepEqual(pop(season,sky,[{...wood,t:'park'}]),all);
  }
  assert.equal(trailShare({wet:1}),trailShare({rain:0}));
});

test('weather changes retire shared slots on time but never remove a visible walker, even in a room', t => {
  weather();
  const a = simulation(t,rows('track'));
  const b = simulation(t,rows('track'),[wood],{reverse:true});
  tick(a);
  tick(a,noon+0.25);
  const seen = [...a.peds];
  assert.ok(seen.length > 1);
  const old = streetFrame(centre,{cars:[]},a,null,noon+0.25);
  weather('summer','rain');
  tick(a,noon+0.5);
  tick(b,noon+0.5);
  tick(b,noon+0.75);
  tick(a,noon+0.75);
  b.street.frame = readStreet(old,centre,noon+0.75);
  b.street.reconcile(b,1,noon+0.75,centre);
  assert.deepEqual(a.snapshot(60,60),b.snapshot(60,60));
  assert.ok(seen.every(p=>a.peds.includes(p)));
  assert.ok(seen.some(p=>p.free));
  tick(a,noon+1,{x:450,z:60});
  assert.ok(!seen.some(p=>a.peds.includes(p)));
  weather();
  b.street.frame = null;
  tick(a,noon+1.25);
  tick(b,noon+1.25);
  tick(a,noon+1.5);
  tick(b,noon+1.5);
  assert.deepEqual(a.snapshot(60,60),b.snapshot(60,60));
  assert.ok(a.peds.length > 1);
});

test('a short shower cannot duplicate people or parties when the weather clears in view', t => {
  weather();
  const sys = simulation(t,rows('footway'),[wood],{houses:2});
  tick(sys);
  tick(sys,noon+0.25);
  const seen = new Set(sys.peds);
  assert.ok(sys.peds.some(p=>p.sch.flow));
  weather('summer','rain');
  tick(sys,noon+0.5);
  assert.ok(sys.peds.some(p=>p.trailFlow));
  assert.ok(sys.snapshot(60,60).length <= 2);
  weather();
  tick(sys,noon+0.75);
  tick(sys,noon+1);
  assert.equal(sys.peds.length,seen.size);
  assert.ok(sys.peds.every(p=>seen.has(p) && p.sch && !p.free));
  assert.equal(sys.forest.leaving.size,0);
});

test('late land use and a cold client agree regardless of road order, without touching held slots', t => {
  weather('winter','clear');
  const a = simulation(t, rows('track'),[]);
  const b = simulation(t, rows('track'),[wood],{reverse:true});
  tick(a);
  const s = a._pool.values().next().value;
  s.held = 1;
  a.changeGreen([wood]);
  tick(a,noon+0.25);
  tick(b,noon+0.25);
  assert.equal(a._pool.get(s.key),s);
  assert.deepEqual(a.snapshot(60,60).filter(r=>r.key!==s.key),b.snapshot(60,60).filter(r=>r.key!==s.key));
  a.changeGreen([]);
  tick(a,noon+0.5);
  assert.ok(a._pool.size > 20);
});
