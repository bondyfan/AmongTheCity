import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround } from './flow-harness.mjs';

test('D11 at km 30, the full strip clears the concrete divider on each carriageway', async()=>{
  const city = await bootCity();
  const { Terrain } = await import('../js/terrain.js');
  const { barrierPlan, STRIDE, K_MEDIAN } = await import('../js/mwplan.js');
  const { roadEnd } = await import('../js/police-spikes/road.js');
  const { laneLayout } = await import('../js/lanes.js');
  const { chunkKey } = await import('../js/geo.js');
  const x = -55100, z = -9687, key = chunkKey(x,z);
  await loadAround(city,x,z);
  const terrain = new Terrain(4800,20);
  terrain.ensure(x,z,1500);
  for (let i=0;i<1000 && terrain._pending.size;i++) await new Promise(r=>setTimeout(r,20));
  const cell = city.chunkIndex.get(key), world = {city,terrain};
  const halves = barrierPlan(cell,key,terrain,0,city).filter(r=>r.k===K_MEDIAN);
  assert.equal(halves.length,2);
  for (const {v,id} of halves) {
    const road = cell.roads.find(r=>r._id===id && r.t==='motorway');
    const {edgeL,ribbonHalf} = laneLayout(road);
    const a = STRIDE*Math.floor((v.length/STRIDE-1)*.5), b = a+STRIDE;
    const nx = v[a+3], nz = v[a+4], y = (v[a+2]+v[b+2])/2;
    // Test a cross-section at the middle of a real 4 m barrier face.
    const d = 6;
    const p = {x:(v[a]+v[b])/2+nx*d,z:(v[a+1]+v[b+1])/2+nz*d,dx:nz,dz:-nx};
    const left = roadEnd(world,p,y,-1,ribbonHalf);
    const right = roadEnd(world,p,y,1,ribbonHalf);
    assert.ok(left>=-edgeL && d-left>=.308 && d-left<.32);
    assert.equal(right,ribbonHalf);
    assert.equal(roadEnd(world,p,y+6,-1,ribbonHalf),ribbonHalf);
  }
});
