import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { local, resolve, worldXZ, Y } from '../js/brezuvky/site.js';
import { FLIGHT, rooms, LEVEL } from '../js/brezuvky/pavilon/layout.js';
register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { makePavilon } = await import('../js/brezuvky/pavilon.js');
const { WALK, INTERIOR } = await import('../js/config.js');
const group = new THREE.Group();
const api = makePavilon({THREE,group,width:34,depth:10.9,height:3.15});

function walk(path,label) {
  let [x,z,y=0] = path[0];
  for (const [endX,endZ,endY=0] of path.slice(1)) {
    const n=Math.ceil(Math.hypot(endX-x,endZ-z)/.08);
    for(let i=1;i<=n;i++) {
      const p={x:x+(endX-x)*i/n,z:z+(endZ-z)*i/n,y};
      const h=api.floorY({...p,maxY:y+INTERIOR.stepUp});
      const hit=resolve({...p},WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom,api.solids);
      assert.ok(!hit,label+' collision '+JSON.stringify(p));
      assert.ok(Math.abs(h-y)<=INTERIOR.stepUp,label+' height '+JSON.stringify(p));
      y=h;
    }
    x=endX;z=endZ;
    assert.ok(Math.abs(y-endY)<.001,label+' end height at '+[x,z]+', got '+y);
  }
}

test('connected pool threshold, atrium, corridor, nine rooms and bathrooms',()=>{
  walk([[28.1,9.35],[47.25,9.35],[47.25,-10.36],[47.25,17.1]],'hall');
  walk([[35,8.15],[35,9.35],[41.32,9.35]],'atrium');
  assert.equal(rooms.length,9);
  for (const r of rooms) {
    const p=(u,v)=>[r.x+u*r.side,r.z0+v];
    walk([[47.25,r.z0+r.entry],p(1.217,r.entry),p(1.217,1.54),p(1.217,r.entry),p(3.69,r.entry)],r.id);
  }
});

test('each private flight goes up and down, with no jump through the ceiling',()=>{
  assert.equal(rooms.filter(r=>r.loft).length,5);
  for(const r of rooms.filter(r=>r.loft)) {
    const p=(u,v,y=0)=>[r.x+u*r.side,r.z0+v,y];
    const path=[p(3.3,r.entry),p(4.93,r.entry),p(4.93,r.stair+.59),
      p(.686,r.stair+.59,LEVEL),p(.686,3.38,LEVEL),p(1.747,3.35,LEVEL)];
    walk(path,r.id);
    walk(path.reverse(),r.id);
    assert.equal(api.floorY({x:r.x+r.side*1.1,z:r.z0+3.3,y:0}),0);
    assert.equal(api.floorY({x:r.x+r.side*3.1,z:r.z0+3.3,y:LEVEL}),0);
    assert.ok(resolve({x:r.x+r.side*2.56,z:r.z0+3.3},WALK.radius,LEVEL+.49,LEVEL+1.72,api.solids));
  }
});

test('separate flight to the suite and bathroom stays above the ground floor',()=>{
  const path=[[41.36,9.35],[41.36,11.31],[47.18,11.31,LEVEL],[47.18,15.427,LEVEL],
    [43.31,15.427,LEVEL],[43.31,13.835,LEVEL]];
  walk(path,'suite');
  walk(path.reverse(),'suite return');
  assert.equal(api.floorY({x:47.18,z:14.5,y:0}),0);
  assert.equal(api.floorY({x:39,z:9.33,y:LEVEL}),0);
});

test('world coordinates retain the exact reachable step height in either wing',()=>{
  for (const r of rooms.filter(r=>r.loft)) {
    for (let i=0;i<FLIGHT.steps;i++) {
      const u=FLIGHT.low+(FLIGHT.high-FLIGHT.low)*(i+.5)/FLIGHT.steps;
      const [x,z]=worldXZ(r.x+r.side*u,r.z0+r.stair+.59);
      const p=local(x,z,Y+LEVEL*i/FLIGHT.steps);
      const top=LEVEL*(i+1)/FLIGHT.steps;
      assert.equal(api.floorY({...p,maxY:top-.02}),0);
      assert.ok(Math.abs(api.floorY({...p,maxY:top})-top)<1e-6);
    }
  }
});

test('independent lamp switches at each door, same switch toggles back',()=>{
  const switches=rooms.map(r=>({x:r.x+r.side*.4,y:0,z:r.z0+r.entry}));
  switches.push({x:47.2,y:LEVEL,z:12.41});
  const names=new Set();
  for(const p of switches) {
    names.add(api.prompt(p));
    assert.match(api.prompt(p),/^Zhasnout /);
    assert.equal(api.interact(p),true);
    assert.match(api.prompt(p),/^Rozsvítit /);
    assert.equal(api.interact(p),true);
  }
  assert.equal(names.size,10);
  for (const r of rooms.filter(r=>r.loft)) {
    const bedside={x:r.x+r.side*.66,y:LEVEL,z:r.z0+3.45};
    const entrance=switches[r.id-1];
    assert.equal(api.interact(bedside),true);
    assert.match(api.prompt(entrance),/^Rozsvítit /);
    assert.equal(api.interact(entrance),true);
  }
  assert.equal(api.prompt({x:47.2,y:0,z:12.41}),'');
  assert.equal(api.interact({x:35,y:0,z:9.35}),false);
});

test('bounded static geometry, correct solids and clean unload',()=>{
  for(const box of api.solids)for(const k of ['x','y','z']) {
    assert.ok(box[k+'1']>box[k+'0']);
  }
  assert.equal(group.children.length,1);
  let draw=0,triangles=0,disposed=0;
  group.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry;
    draw++;triangles+=g.index.count/3;
    g.computeBoundingSphere();
    assert.ok(Number.isFinite(g.boundingSphere.radius));
    g.addEventListener('dispose',()=>disposed++);
  });
  assert.equal(draw,11);
  assert.ok(triangles<125000,'triangles '+triangles);
  api.update(.016,{x:44,z:9,y:0},1);
  api.dispose();
  assert.equal(group.children.length,0);
  assert.equal(disposed,draw);
});
