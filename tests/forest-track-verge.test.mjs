import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { CityWorld } = await import('../js/city.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { GroundContact } = await import('../js/ground-contact.js');
const { trackedLayer } = await import('../js/forest-track.js');

// Read the actual triangles, independently of the height function being tested.
function samples(t, tags = {}, slope = 0, raised = false) {
  const road = {t:'track', w:3, p:[[12,60],[108,60]], s:'dirt', d:0, v:0,
    _len:96, _home:'0,0', _id:75, ...tags};
  const cell = {roads:[road], rails:[], buildings:[], green:[], water:[], paved:[],
    trees:[], signs:[], crossings:[], furniture:[], barriers:[], power:[], calming:[]};
  const terrain = {ready:()=>true, heightAt:(x,z)=>200+slope*(z-60), res:20};
  if (raised) {
    // A neighbouring fill can lift the ground to the track's cutting
    // limit, 11 cm above the raw grid, without touching the actual tread.
    cell.roads.push({...road, _id:76, t:'footway', w:1.6, p:[[12,64],[108,64]],
      _prof:{terrain,ready:true,n:2,ds:96,y:[200.9,200.9]}});
  }
  const city = {chunkIndex:new Map([['0,0',cell]]), tile:4800, pois:[], waterways:[]};
  const mats = Object.assign(makeMaterials(), {terrain, trees:false, lamps:false,
    facades:false, hidden:new Set()});
  const chunk = buildChunkMeshes(city,0,0,mats);
  t.after(()=>chunk.traverse(m=>m.geometry?.dispose()));
  const world = Object.assign(Object.create(CityWorld.prototype),{
    city, terrain, mats, ground:{classAt:()=>0}, built:new Map([['0,0',chunk]])
  });
  const contact = new GroundContact();
  return (d, x = 56) => {
    const z = 60+d, out = {};
    contact.prepare(world,x,z,0);
    const tyre = world.surfaceY(x,z,200).y, foot = world.heightAt(x,z,200);
    assert.ok(contact.read(out,world,{y:tyre},x,z));
    return {y:out.y, slope:out.sz, trail:trackedLayer(out.v), tyre, foot};
  };
}

for (const s of ['dirt','grass','gravel','asphalt']) {
  test(s+' track rolls off past both wheel lines without a raised lip',t=>{
    const sample = samples(t,{s});
    for (const sign of [-1,1]) {
      const rut = sample(.77*sign), edge = sample(1.5*sign);
      assert.ok(rut.y < sample(0).y && edge.y < rut.y);
      assert.ok(edge.y-200 < .08);
      for (const d of [.8,1.1,1.42,1.5,1.61,1.8]) {
        const q = sample(d*sign);
        assert.ok(q.trail && q.slope*sign < 0 && Math.abs(q.slope)<.15);
        assert.ok(Math.abs(q.slope-edge.slope)<.001);
        assert.ok(Math.abs(q.foot-q.y)<.002);
        if (d<=1.5) assert.ok(Math.abs(q.tyre-q.y)<.002);
      }
      assert.ok(Math.abs(sample(1.849*sign).tyre-sample(1.851*sign).tyre)<.004);
    }
  });
}

test('a raised neighbouring corridor supports the tread and the outer tyre',t=>{
  const sample = samples(t,{},0,true);
  const edge = sample(1.5);
  assert.ok(edge.trail && edge.y>200.11 && edge.y<200.12);
  assert.ok(Math.abs(edge.y-edge.tyre)<.002);
  assert.ok(Math.abs(edge.y-edge.foot)<.002);
  assert.ok(Math.abs(sample(1.849).tyre-sample(1.851).tyre)<.004);
});

test('a narrow path retains its centre and slopes to the meadow on both sides',t=>{
  const sample = samples(t,{t:'path', w:1.6});
  assert.ok(Math.abs(sample(0).y-200.108)<.001);
  for (const d of [-.9,-.6,.6,.9]) {
    const p = sample(d);
    assert.ok(p.y<200.08 && p.trail && Math.abs(p.foot-p.y)<.002);
  }
});

test('downhill shoulder follows the hillside on either side, also at the round end',t=>{
  for (const sign of [-1,1]) {
    const sample = samples(t,{},sign*.075);
    for (const d of [.9,1.25,1.5,1.7]) {
      const p = sample(-d*sign);
      assert.ok(p.trail && Math.abs(p.foot-p.y)<.002);
      assert.ok(Math.abs(p.tyre-p.y)<.003);
    }
    for (const x of [10.5,109.5]) {
      const tip = sample(0,x);
      assert.ok(tip.trail && tip.y<200.08);
      assert.ok(Math.abs(tip.foot-tip.y)<.003);
      assert.ok(Math.abs(tip.tyre-tip.y)<.003);
    }
  }
});
