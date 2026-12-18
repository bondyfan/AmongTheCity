import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { stampDistricts, district, styleSeed, shoppingStreet, OLD, ESTATE, VILLAGE, SUBURB, WORKS } from '../js/czech-districts.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { _setRegionForTest } from '../js/regions.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { landmarkOf, indexModels, landmarkSolids, LandmarkBatch } = await import('../js/landmarks.js');
const { buildingPlan, classify, hasInterior } = await import('../js/interiors.js');
const { buildingWallHex, facadeRows_ } = await import('../js/meshes.js');
const { shellPieces } = await import('../js/pieces.js');
const { streetEdges } = await import('../js/czech-fronts.js');

function stamp(buildings, roads = []) {
  buildings.forEach((f,i) => { f._id = i+1; });
  stampPartyWalls(buildings);
  for (const step of stampDistricts(buildings, roads)) { /* drain the streaming steps */ }
  return buildings;
}
function tile(key) {
  const d = JSON.parse(readFileSync(new URL('../public/data/tiles/'+key+'.json', import.meta.url)));
  return stamp(d.buildings, d.roads);
}
const pce = tile('0_-1');
function near(list,x,z,r=105) {
  return list.filter(b=>Math.hypot(b.o[0][0]-x,b.o[0][1]-z)<r);
}
function houses(t, r, lv) {
  return Array.from({length:6}, (_,i) => {
    const x=1+(i%3)*15,z=5+Math.floor(i/3)*21;
    return { o:[[x,z],[x+10,z],[x+10,z+12],[x,z+12]],t,r,lv,h:lv*3.1+1.2 };
  });
}
test('real streets produce distinct districts, including a separate town', () => {
  const avenue = near(pce,1320,-600);
  assert(avenue.filter(shoppingStreet).length>15);
  assert(near(pce,277,-2020).filter(b=>district(b)===ESTATE).length>=4);
  assert(near(pce,1622,-3753).filter(b=>district(b)===VILLAGE).length>=25);
  for (const group of [near(tile('-9_0'),-39765,368),near(tile('0_1'),2764,8934)]) {
    assert(group.filter(b=>district(b)===OLD).length > group.length*.5);
  }
});
test('new development, village, industrial and slab estate use different evidence', () => {
  for (const [t,r,n,expected] of [['house','hipped',1,SUBURB],['house','gabled',2,VILLAGE],
    ['warehouse','flat',1,WORKS],['apartments','flat',6,ESTATE]]) {
    assert(stamp(houses(t,r,n)).every(b=>district(b)===expected));
  }
});
test('feature index changes, vertex winding and structured cloning preserve decoration', () => {
  const original=houses('house','gabled',2), other=structuredClone(original).reverse();
  for (const b of other) b.o.reverse();
  const a=stamp(original), b=stamp(other).reverse();
  assert(new Set(a.map(styleSeed)).size===a.length);
  for (let i=0;i<a.length;i++) {
    assert.equal(a[i]._cz,b[i]._cz);
    assert.equal(buildingWallHex(a[i]),buildingWallHex(b[i]));
    const near=buildingPlan(a[i],[],[]);
    const far=structuredClone(b[i]);
    assert.equal(facadeRows_(far,classify(far)).variant,near.rows.variant);
  }
});
test('survey does not invent a material over a supplied wall colour or decorate sealed buildings', () => {
  const b=houses('house','hipped',2);
  b[0].c='#a14d68'; b[1].sealed=1; b[2].y=5; b[3].t='roof';
  stamp(b);
  assert.equal(buildingWallHex(b[0]),0xa14d68);
  for (let i=1;i<=3;i++) assert.equal(b[i]._cz,undefined);
});
test('the island opts out of Czech architecture', () => {
  try {
    _setRegionForTest('mahe');
    assert(stamp(houses('house','hipped',2)).every(b=>b._cz===undefined));
  } finally { _setRegionForTest(null); }
});
test('manual entries keep their solids and geometry after survey and worker transfer', () => {
  for (const id of ['zelena-brana','predbrani','divadlo']) {
    const matches=pce.filter(b=>landmarkOf(b)?.id===id);
    assert.equal(matches.length,1);
    const f=structuredClone(matches[0]);
    assert.equal(landmarkOf(f).id,id);
    assert(landmarkSolids(f).length);
    const batch=new LandmarkBatch();
    batch.add(landmarkOf(f),f,220);
    assert(batch.sink.tris>0);
  }
});
test('manual index covers overlapping regions, a grid seam and changed map geometry', () => {
  const model={ id:'atelier', region:'future', at:[128.1,10], area:120, top:6, r:1, build(){} };
  const b={o:[[122.9,4],[132.9,4],[132.9,16],[122.9,16]], t:'house'};
  const index=indexModels([{...model, id:'other',region:'another',at:[127.5,10],kind:'warehouse'}, model]);
  assert.equal(index.find(b),model);
  assert.equal(index.find({...b,o:b.o.map(([x,z])=>[x+20,z])}),null);
  assert.equal(index.find({...b,o:b.o.map(([x,z])=>[x,z*2-10])}),null);
  assert.throws(()=>indexModels([model,model]),/Duplicate/);
  assert.throws(()=>indexModels([{...model,build:undefined}]),/Invalid/);
});
test('real near shell details stay finite, bounded, and off shared walls', () => {
  let count=0, decorated=0;
  for (const b of [...near(pce,1320,-600),...near(pce,1622,-3753),...near(pce,277,-2020)]) {
    if (!hasInterior(b)||landmarkOf(b)) continue;
    const plan=buildingPlan(b,[],[],220);
    const edges=streetEdges(plan,plan.rows);
    if (!edges?.size) continue;
    for (const i of edges) assert(!b._pw?.[i]);
    const pieces=shellPieces(plan);
    const detail=pieces.filter(p=>p.weak && p.pin && p.kind==='ext' && p.leaf==='ext');
    assert(detail.length<=36*edges.size*plan.storeys);
    for (const p of detail) {
      assert([p.x,p.y,p.z,p.yaw].every(Number.isFinite));
      assert([p.hx,p.hy,p.hz].every(n=>n>0 && Number.isFinite(n)));
    }
    if (detail.length) decorated++;
    count++;
  }
  assert(count>15 && decorated>10);
});

test('station render groups leave the draw list and return without rebuilding', async () => {
  const { StationPassages } = await import('../js/station-passages.js');
  const passages = new StationPassages({}, {});
  const s = passages.stations.find(s=>s.deck);
  const below=s.group={}, above=s.platformsGroup={};
  passages.updateVisibility({x:-39764,z:389},650);
  assert.equal(above.visible,false);
  assert.equal(below.visible,false);
  passages.updateVisibility({x:s.x,z:s.z},650);
  assert.equal(above.visible,true);
  assert.equal(below.visible,true);
  assert.equal(s.group,below);
});
