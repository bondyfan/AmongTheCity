import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { lots } from '../js/brozanska-ultra/houses/lots.js';
import { district, housePalette, houseWear, stampDistricts, VILLAGE, SUBURB, OLD } from '../js/czech-districts.js';
import { packVertices, vertexLayout } from '../js/webgpu/geometry.js';
import { FRONT, streetInstance } from '../js/webgpu/street-instance.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Color, Matrix4, MeshLambertMaterial } = await import('three');
const { buildBuildingsMesh, buildingWallHex } = await import('../js/meshes.js');
const { buildingPlan, classify } = await import('../js/interiors.js');
const { shellPieces } = await import('../js/pieces.js');
const { INTERIOR, WALL_AO } = await import('../js/config.js');
const { houseMaterials } = await import('../js/brozanska-ultra/houses/materials.js');
const { chunkKey } = await import('../js/geo.js');

const manifest = JSON.parse(readFileSync(new URL('../public/data/regions/cz/manifest.json',import.meta.url)));
function tile(tx,tz) {
  const i = manifest.tiles.findIndex(t => t.tx===tx && t.tz===tz);
  const bytes = readFileSync(new URL('../public/'+manifest.tiles[i].f,import.meta.url));
  const { buildings, roads } = decodeMap(gunzipSync(bytes));
  buildings.forEach((f,j) => { f._id = (i+1)*1048576+j+1; });
  stampPartyWalls(buildings);
  for (const _ of stampDistricts(buildings, roads)) { /* drain */ }
  return buildings;
}
const village = tile(0,0).filter(f => district(f) === VILLAGE && !f.c && !f.bm && !f.n && classify(f) === 'house');
const meadow = village.filter(f => f.o[0][0] > 2140 && f.o[0][0] < 2270 && Math.abs(f.o[0][1]-4002) < 25);

test('ordinary Czech plaster keeps cool, warm and light pigments across the village stock', () => {
  const colours = village.map(f => new Color(buildingWallHex(structuredClone(f))));
  for (const match of [c => c.g-c.r > .08, c => c.b-c.r > .12, c => c.r-c.b > .35,
    c => Math.min(c.r,c.g,c.b) > .76]) {
    assert.ok(colours.filter(match).length > colours.length*.04);
  }
  const [a,b] = [...meadow].sort((a,b) => b.o[0][0]-a.o[0][0]).map(f => new Color(buildingWallHex(structuredClone(f))));
  assert.ok(Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b) > .25);
});

test('Brozanská keeps its surveyed wall colours beyond the street layer', () => {
  const homes = new Map(tile(0,-1).map(f => [f._id,f]));
  for (const [id,style] of lots) {
    if (style) assert.equal(buildingWallHex(homes.get(id)),style.wall);
  }
});

test('plaster distinguishes a cottage, family house and new suburb, leaving surveyed treatments alone', () => {
  const f = {...meadow[0], lv:1, r:'gabled'};
  const modern = {...f, _cz:(f._cz & ~7) | SUBURB};
  assert.notEqual(housePalette(f),housePalette({...f,lv:2}));
  assert.notEqual(housePalette(f),housePalette(modern));
  assert.ok(houseWear(modern) < houseWear(f));
  for (const field of [{c:'#346db1'}, {n:'Vila'}, {bm:2}, {bm:6}, {_sq:[3,5]}, {sealed:1},
    {_cz:(f._cz & ~7) | OLD}, {o:[[-95700,-6010]]}, {_cz:undefined}]) {
    assert.equal(housePalette({...f,...field}),null);
    assert.equal(houseWear({...f,...field}),1);
  }
  assert.equal(buildingWallHex({...f,c:'#346db1'}),0x346db1);
});

test('Mikulovice walls keep their pigment in WebGPU shell, packed chunk and street finish', t => {
  assert.equal(meadow.length,4);
  const materials = houseMaterials();
  t.after(() => materials.dispose());
  for (const source of meadow) {
    const f = structuredClone(source), far = structuredClone(source);
    const plan = buildingPlan(f,[],[],220);
    plan.wallHex = buildingWallHex(f);
    const walls = shellPieces(plan).filter(p => p.kind==='ext' && p.uv && !p.weak);
    assert.ok(walls.length && walls.every(p => p.col===plan.wallHex));
    const lime = new Color(plan.wallHex), wear = houseWear(f);
    const packed = new Float32Array(40);
    const mat = materials.finish(plan,plan.wallHex,true,wear);
    streetInstance(packed,0,mat,new Matrix4().makeScale(5,3,INTERIOR.extT+INTERIOR.linT));
    mat.dispose();
    assert.equal(packed[27],FRONT.shell);
    assert.equal(packed[24],Math.fround(wear));
    assert.equal(new Color().fromArray(packed,16).getHex(),plan.wallHex);
    far._home=chunkKey(...far.o[0]);
    const [cx,cz]=far._home.split(',').map(Number);
    const city = {chunkIndex:new Map([[far._home,{buildings:[far],roads:[]}]])};
    const mats = {facades:true, _facadeMat:new MeshLambertMaterial({vertexColors:true})};
    for (const shellLod of [false,true]) {
      const group = buildBuildingsMesh(city,cx,cz,{...mats,shellLod});
      const attr = group.children.find(m => m.material===mats._facadeMat).geometry.attributes;
      const bytes = new Uint8Array(packVertices(attr).buffer);
      let matched=0;
      for (let i=0; i<attr.position.count; i++) {
        if (Math.abs(attr.normal.getY(i))>.01 || attr.uv.getY(i)>.875) continue;
        const k=i*vertexLayout.arrayStride+20;
        // A single storey's entire textured wall can be below the 4 m AO cutoff.
        const ao = WALL_AO+(1-WALL_AO)*Math.min(1,attr.position.getY(i)/4);
        for (const [j,v] of lime.toArray().entries()) assert.ok(Math.abs(bytes[k+j]/255-v*ao)<.002);
        matched++;
      }
      assert.ok(matched>=4,'packed wall vertices checked');
      group.traverse(o => o.geometry?.dispose());
    }
    mats._facadeMat.dispose();
  }
});
