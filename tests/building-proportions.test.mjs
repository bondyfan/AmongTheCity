import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { fitBuilding } from '../js/building-proportions.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { stampDistricts, VILLAGE, OLD } from '../js/czech-districts.js';
import { roofOf } from '../js/typology.js';
import { buildingPlan, storeyPlan } from '../js/interiors.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { roofGeometry } = await import('../js/meshes.js');
const tile = decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc', import.meta.url))));
const buildings = tile.buildings.filter(b => {
  const [x,z] = b.o[0];
  return x > 1160 && x < 1520 && z > -3950 && z < -3450;
});
const find = (x,z) => buildings.find(f => f.o[0][0] === x && f.o[0][1] === z);
stampPartyWalls(buildings);
for (const _ of stampDistricts(buildings, tile.roads)) {}
buildings.forEach(fitBuilding);

test('Staré Hradiště: the narrow building beside the crossing has one floor and a low roof in both tiers', () => {
  const f = find(1453.5,-3794.8);
  assert.equal(f.h,3.65);
  assert.equal(storeyPlan(f).storeys,1);
  const plan = buildingPlan(f, tile.roads, buildings, 218);
  assert.equal(plan.top,218+f.h);
  assert.equal(plan.storeys,1);
  assert.equal(plan.roof.rise,.65);
  const g = roofGeometry(f,plan.top,0xdddddd);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.min.y <= plan.top && g.boundingBox.max.y < plan.top+1.6);
  g.dispose();
});

test('the roundabout, pitch and garden corrections preserve the town hall and tagged houses', () => {
  for (const [x,z] of [[1388.6,-3712.3],[1437.8,-3848.7],[1440.1,-3799.3],[1386.7,-3635.6],
    [1357.4,-3623],[1384.2,-3622.2],[1215,-3645.5],[1414.2,-3664]]) {
    const b = find(x,z);
    assert.ok(b.h <= 3.6 && b.lv === 1, String([x,z]));
    const before = structuredClone(b);
    fitBuilding(b);
    assert.deepEqual(b,before);
  }
  const hall = buildings.find(b => b.n === 'Obecní dům Staré Hradiště');
  assert.deepEqual([hall.h,hall.lv],[7.4,2]);
  assert.ok(buildings.some(b => b.t === 'house' && b.h === 10 && b.lv === 2));
});

test('small anonymous village footprints are constrained without changing protected heights or urban rows', () => {
  const base = {o:[[2100,800],[2103,800],[2103,808],[2100,808]],h:7.4,r:'gabled',t:'house',_cz:VILLAGE};
  for (const tags of [{lv:2},{h:8},{measuredHeight:true},{mappedRoof:true},{y:2},{rh:4},{rd:0},
    {n:'Kaple'},{t:'tower'},{u:'bakery'},{_pw:1},{_cz:OLD},{busShelter:true},{_lm:true},{_id:141563488}]) {
    const b = {...base,...tags};
    fitBuilding(b);
    assert.deepEqual(b,{...base,...tags});
  }
  const b = {...base};
  fitBuilding(b);
  assert.equal(b.lv,1);
  assert.equal(b.o,base.o);
  assert.equal(b.r,'flat');
});

test('a gable over a deep cut follows the outline, while a regular rectangle keeps its ridge', () => {
  const angled = find(1388.6,-3712.3);
  assert.equal(roofOf(angled,'civic').shape,'cap');
  const rectangle = {o:[[2000,0],[2010,0],[2010,12],[2000,12]],h:4.3,r:'gabled',t:'house'};
  assert.equal(roofOf(rectangle,'house').shape,'gable');
  const notch = {...rectangle,_roof:null,_shape:null,
    o:[[2000,0],[2004,0],[2004,4],[2006,4],[2006,0],[2010,0],[2010,12],[2000,12]]};
  assert.equal(roofOf(notch,'house').shape,'cap');
});
