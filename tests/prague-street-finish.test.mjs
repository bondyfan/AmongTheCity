import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { ROAD_FINISH: F, pragueStreet, streetQuad, utilityCut } = await import('../js/prague-streets.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { SURF } = await import('../js/surfaces.js');
const { encode, decode } = await import('../js/geomcodec.js');
const { CHUNK } = await import('../js/config.js');

const classify = (r, region = 'cz') => pragueStreet(r, SURF[r.s ?? 'asphalt'], SURF, region);
function way(x, z, t = 'residential', s = 'asphalt') {
  return { p: [[x,z],[x+40,z],[x+80,z+10]], w: 6, d: 1, t, s, n: 'Zkušební', _len: 40 + Math.hypot(40,10) };
}
function streets(tile) {
  const file = new URL('../public/data/regions/cz/tiles/' + tile + '.atc', import.meta.url);
  return decodeMap(gunzipSync(readFileSync(file))).roads;
}

test('only Prague receives the finish, including when another region uses the same coordinates', () => {
  const r = way(-95600,-6200);
  assert.ok(classify(r));
  assert.equal(classify(r,'mahe'), null);
  assert.equal(classify(r,'be-liege'), null);
  assert.equal(classify(way(230,-1900)), null);
  for (const extra of [{br:1},{rb:1},{_runway:true},{d:0},{s:'dirt'},{s:'concrete'},{s:'gravel'},{t:'taxiway'}])
    assert.equal(classify({...r,...extra}), null);
  assert.equal(streets('0_-1').filter(r=>classify(r)).length, 0);
});

test('a road entering Prague changes only after both stations are on the Prague side', () => {
  const r = way(-74000,-4900);
  r.p = [[-74000,-4900],[-77000,-4900],[-77050,-4900]];
  const profile = classify(r);
  const frame = {q:r.p,along:[0,3000,3050]};
  const sink = {mark:()=>36};
  assert.ok(profile);
  streetQuad(sink,profile,3,frame,0);
  assert.equal(sink.pragueRoads,undefined);
  streetQuad(sink,profile,3,frame,1);
  assert.equal(sink.pragueRoads[0],6);
});

test('mapped stones stay stone and the named asphalt streets vary across central and outer tiles', () => {
  for (const tile of ['-20_-2','-18_-2']) {
    const ages = new Set();
    let stone = 0, main = 0;
    for (const r of streets(tile)) {
      if (!r.d || !r.n) continue;
      const style = classify(r);
      if (!style) continue;
      assert.deepEqual(classify({...r, _id: 918}), style);
      if (r.s === 'cobble') {
        assert.ok([F.oldGranite,F.granite].includes(style.finish));
        if (style.finish === F.oldGranite) stone++;
      }
      if (r.s !== 'asphalt') continue;
      if (r.t === 'residential') ages.add(style.finish);
      if (['motorway','primary','secondary'].includes(r.t)) {
        assert.ok(style.finish <= F.patched);
        if (style.finish === F.new) main++;
      }
    }
    assert.ok(main > 0);
    assert.equal(stone > 0, tile === '-20_-2');
    assert.deepEqual(ages, new Set([F.new,F.used,F.patched,F.worn,F.trench]));
  }
});

function packedRoad(road) {
  const [x,z] = road.p[0], cx = Math.floor(x/CHUNK), cz = Math.floor(z/CHUNK);
  const key = cx + ',' + cz;
  const cell = { buildings:[], roads:[{...road,_home:key,_id:1}], rails:[], water:[], green:[], paved:[], trees:[] };
  const city = { chunkIndex:new Map([[key,cell]]), tile:4800 };
  const mats = makeMaterials();
  mats.terrain = { res:20, ready:()=>true, heightAt:()=>210, missed:false };
  mats.trees = false;
  mats.facades = false;
  mats.ortho = null;
  const group = buildChunkMeshes(city,cx,cz,mats,'full');
  const restored = decode(encode(group,mats),mats);
  return restored.children.find(m=>m.userData.streetEnd != null).geometry.attributes;
}

test('only the Charles Bridge deck carries the inset granite courses across the worker codec', () => {
  const ways = streets('-21_-2').filter(r => r.br && r.n === 'Karlův most');
  assert.equal(ways.length, 3);
  for (const way of ways) {
    assert.equal(classify(way).finish, F.charles);
    assert.notEqual(classify({...way, br:0})?.finish, F.charles);
    assert.equal(classify({...way, n:'Jiný most'}), null);
    assert.equal(classify(way, 'mahe'), null);
    const {surf,uv1} = packedRoad(way);
    let slabs = 0;
    for (let i=0; i<surf.count; i++) {
      if (Math.floor((uv1.getY(i) % .5)*32) !== F.charles) continue;
      assert.equal(surf.getX(i), SURF.cobble);
      assert.ok(uv1.getX(i+1)>uv1.getX(i));
      assert.ok(uv1.getY(i)<.5 && uv1.getY(i+2)>.5);
      slabs++;
      i+=5;
    }
    assert.ok(slabs > 0);
  }
});

test('actual road mesh keeps paint, lane wear and continuous metre coordinates through the worker codec', () => {
  const road = way(-95508,-6225,'secondary');
  const {surf,uv,uv1} = packedRoad(road);
  assert.ok(uv1 && uv1.count === surf.count);
  const style = classify(road);
  let paint = 0, deck = 0, end = null;
  for (let i=0; i<surf.count; i++) {
    const code = uv1.getY(i);
    if (surf.getX(i) === SURF.paint) {
      assert.equal(code,0);
      paint++;
    }
    if (code === 0) continue;
    assert.equal(surf.getX(i),SURF.asphalt);
    assert.equal(Math.floor((code % .5)*32),style.finish);
    assert.ok(uv.getY(i) > 0);
    if (deck%6 === 0) {
      const start = uv1.getX(i)*1024;
      if (end != null) assert.equal(start,end);
      end = uv1.getX(i+1)*1024;
      assert.ok(end > start);
      assert.ok(code < .5 && uv1.getY(i+2) > .5);
    }
    deck++;
  }
  assert.ok(deck>=12 && paint>0);
  assert.ok(Math.abs(end-style.phase-road._len)<.02);
  assert.equal(packedRoad(way(5,30,'secondary')).uv1,undefined);
});

test('one mapped lane on Old Town setts has no invented divider, two lanes retain paint', () => {
  const street = way(-95508,-6225,'residential','cobble');
  street.p[2][1] = street.p[0][1];
  street._len = 80;
  assert.equal(classify(street).finish,F.oldGranite);
  // This fixture has no kerb. Its two edge lines must survive either way.
  function lines({position, surf, uv1}) {
    const deck = surf.array.findIndex((s,i)=>s===SURF.cobble && uv1.getY(i)>0);
    assert.ok(deck>=0);
    const a = position.getZ(deck), b = position.getZ(deck+2);
    const found = new Set();
    for (let i=0;i<surf.count;i++) if (surf.getX(i)===SURF.paint) {
      const t = (position.getZ(i)-a)/(b-a);
      found.add(t<.25 ? 'left' : t>.75 ? 'right' : 'centre');
    }
    return found;
  }
  assert.deepEqual(lines(packedRoad({...street,ln:1})), new Set(['left','right']));
  assert.deepEqual(lines(packedRoad({...street,ln:2})), new Set(['left','right','centre']));
});

test('repairs at a gully stop inside the kerb, follow the slope and remain below the iron', () => {
  const quads = [], sink = {quad(...pts) { quads.push(pts); }};
  const point = {x:-95620,z:-6200,dx:1,dz:0};
  const yAt = s => 210+s*.03;
  for (let phase=0;phase<8;phase++) {
    utilityCut(sink,{finish:F.new,phase},point,12,2.74,3,yAt,true);
  }
  assert.equal(quads.length,0);
  for (let phase=0;phase<8;phase++)
    utilityCut(sink,{finish:F.trench,phase},point,12,2.74,3,yAt,true);
  assert.ok(quads.length>0);
  for (const quad of quads) for (let i=0;i<12;i+=3) {
    const y = quad[i+1]-yAt(12+quad[i]-point.x);
    assert.ok(y>0 && y<.006);
    assert.ok(quad[i+2]>point.z-3 && quad[i+2]<point.z-2.1);
  }
});
