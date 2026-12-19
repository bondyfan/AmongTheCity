import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { CRANES, BASE, FENCE, PIT, GRADE, oldFence, inYard, collideYard } from '../js/pernerka/plan.js';
import { Terrain } from '../js/terrain.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Pernerka } = await import('../js/pernerka/world.js');
const { Helicopter } = await import('../js/helicopter.js');

test('Pardubice excavation crosses the tile seam and stops short of the station',()=>{
  const t=new Terrain();
  for(const key of ['0,-1','-1,-1']) t.grids.set(key,new Int16Array(t.n*t.n).fill(2200));
  for(const [x,z] of [...PIT,[-.01,-266],[.01,-266],[118,-230],[57,-269]]) {
    assert.ok(t.heightAt(x,z)<GRADE+BASE);
    assert.ok(inYard(x,z));
  }
  for(const [x,z] of [...FENCE,[25,-122],[0,-174],[162,-238],[-70.4,-337.3],[116,-193]]) {
    assert.equal(t.heightAt(x,z),220);
    assert.equal(t.stampDelta(x,z),0);
  }
});

test('both regional tiles retain all mapped lanes and paths with clearance',()=>{
  const terrain=new Terrain();
  for(const key of ['0,-1','-1,-1']) terrain.grids.set(key,new Int16Array(terrain.n*terrain.n).fill(2200));
  let retired=0,samples=0;
  for(const col of [-1,0]) {
    const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+col+'_-1.atc',import.meta.url))));
    retired+=data.barriers.filter(oldFence).length;
    for(const road of data.roads) for(let j=1;j<road.p.length;j++) {
      const [x,z]=road.p[j-1],[u,v]=road.p[j];
      if(Math.min(x,u)>210 || Math.max(x,u)<-100 || Math.min(z,v)>-110 || Math.max(z,v)<-365) continue;
      const n=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)*2));
      for(let i=0;i<=n;i++) {
        const p={x:x+(u-x)*i/n,z:z+(v-z)*i/n};
        assert.equal(collideYard(p,road.w/2+1),false,JSON.stringify(road.p));
        assert.equal(terrain.stampDelta(p.x,p.z),0);
        samples++;
      }
    }
  }
  assert.ok(samples>1000);
  assert.equal(retired,2);
});

test('the fence blocks wheel and foot probes, including a save in the field',()=>{
  for(const [x,z] of [[30,-192],[30,-191.8],[36,-196],[61,-262],[184,-291]]) {
    const p={x,z};
    assert.ok(collideYard(p,.5,GRADE));
    assert.equal(inYard(p.x,p.z),false);
  }
  assert.equal(collideYard({x:30,z:-191},.38,GRADE),false);
});

test('mast and boom use absolute flight altitude, with clear sky above',()=>{
  const scene=new Scene(), yard=new Pernerka(scene);
  const world={pernerka:yard,heightAt:()=>210,collide:(p,r,o)=>yard.collide(p,r,o.aboveY)};
  assert.equal(CRANES.length,7);
  assert.equal(Math.max(...CRANES.map(c=>c.top-BASE-3.2)),64.5);
  for(const c of CRANES) {
    assert.ok(inYard(c.x,c.z));
    const h=new Helicopter(scene,c.x+.5,c.z,0,world);
    h.y=GRADE+24;
    h.update(.016,{},world);
    assert.ok(Math.hypot(h.x-c.x,h.z-c.z)>1.4);
    const p={x:c.x+24*Math.cos(c.angle),z:c.z+24*Math.sin(c.angle)};
    assert.equal(yard.collide(p,1,GRADE+75),false);
    assert.equal(yard.collide(p,1,GRADE+c.top),true);
  }
});

test('the site streams once, moves loaded hooks and releases geometry and textures on departure',()=>{
  const scene=new Scene(), yard=new Pernerka(scene), near={x:25,z:-122};
  yard.update(near);
  const root=yard.root, lift=root.getObjectByName('Pernerka / kladkostroje');
  assert.ok(root.children.length<=10);
  const before=lift.instanceMatrix.array.slice();
  root.userData.hoists(2);
  assert.ok(lift.instanceMatrix.array.every(Number.isFinite));
  assert.notDeepEqual(lift.instanceMatrix.array,before);
  yard.update({x:780,z:-190});
  assert.ok(root.children.some(m=>!m.visible));
  yard.update(near);
  assert.equal(yard.root,root);
  assert.ok(root.children.every(m=>m.visible));
  let dropped=0, textures=0;
  for(const m of root.children) {
    m.geometry.addEventListener('dispose',()=>dropped++);
    m.material.map?.addEventListener('dispose',()=>textures++);
  }
  yard.update({x:3000,z:30});
  assert.equal(dropped,root.children.length);
  assert.ok(textures>0);
  assert.equal(scene.children.length,0);
  yard.update(near);
  assert.equal(scene.children.length,1);
  assert.notEqual(yard.root,root);
});
