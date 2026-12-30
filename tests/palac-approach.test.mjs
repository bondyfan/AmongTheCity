import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {createHash} from 'node:crypto';

import {worldAt,BASE} from '../js/palac/plan.js';
import {WorldRepairs} from '../js/world-repairs.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {streamPalac}=await import('../js/palac/world.js');
const {preparePalac}=await import('../js/palac/prepare-upload.js');

function visit(t){
  const before=globalThis.document;
  const ctx=new Proxy({measureText:()=>({width:200}),createLinearGradient:()=>({addColorStop(){}})},
    {get:(target,key)=>target[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const repairs=new WorldRepairs();
  const sim={scene:new Scene(),city:{buildings:[{n:'Palác Pardubice'}]},prefetch:true,
    world:{repairs,terrain:{ready:()=>true},surfaceY:()=>({y:220}),heightAt:()=>210}};
  t.after(()=>{
    sim.palac?.dispose();
    if(before)globalThis.document=before;
    else delete globalThis.document;
  });
  const step=d=>streamPalac(sim,{x:758-d,z:-525});
  step(305);
  return {sim,step,repairs,m:sim.palac};
}

function fingerprint(m){
  const hash=createHash('sha256');
  const row=x=>hash.update(JSON.stringify(x));
  m.k.root.traverse(o=>{
    row([o.name,o.visible,o.material?.type,o.material?.side]);
    if(!o.geometry)return;
    for(const [name,a] of Object.entries(o.geometry.attributes)){
      row([name,a.itemSize,a.normalized,a.array.constructor.name]);
      hash.update(a.array);
    }
    if(o.geometry.index)hash.update(o.geometry.index.array);
  });
  for(const [key,boxes] of m.solid.cells){
    row(key);
    for(const b of boxes)row([b.u,b.v,b.y,b.w,b.d,b.top,b.du,b.dv,b.kind,b.fixture?.id,b.rayOnly,b.raised]);
  }
  for(const [key,boxes] of m.lights.cells)row([key,...boxes.map(b=>b.item.id)]);
  row([...m.k.fittings.pieces.keys()]);
  row(m.k.lighting.lamps);
  return hash.digest('hex');
}

test('Palác publishes all decks, collision and lamp targets at the same distance as a cold visit',t=>{
  const {step,m}=visit(t);
  const old=m.solid.cells,lights=m.lights.cells;
  const counts=map=>[map.size,[...map.values()].reduce((s,r)=>s+r.length,0)];
  const wallsBefore=counts(old),lightsBefore=counts(lights);
  for(const d of [274,269,264,259,254,250,450,245]){
    step(d);
    assert.ok(!m.ready);
    assert.equal(m.sections.length,0);
    assert.equal(m.todo.size,0);
    assert.equal(m.solid.cells,old);
    assert.deepEqual(counts(old),wallsBefore);
    assert.equal(m.lights.cells,lights);
    assert.deepEqual(counts(lights),lightsBefore);
    assert.ok(m.approach.floors.every(f=>!f.group.visible));
  }
  assert.equal(m.approach.floors.length,4);
  const occupied=(s,b)=>{
    const {x,z}=worldAt(b.u,b.v);
    return s.occupied(x,BASE+(b.y+b.top)/2,z);
  };
  const walls=[...m.k.solids.cells.values()].flat();
  const wall=walls.find(b=>b.kind==='wall' && occupied(m.k.solids,b) && !occupied(m.solid,b));
  assert.ok(wall);
  step(244);
  assert.ok(m.ready);
  assert.equal(m.k.solids,m.solid);
  assert.ok(occupied(m.solid,wall));
  assert.deepEqual(m.sections.map(s=>s.level),[0,1,2,-1,0]);
  const first=fingerprint(m);
  while(m.todo.size)step(244);
  const all=fingerprint(m);
  const cold=visit(t);
  cold.step(244);
  assert.equal(fingerprint(cold.m),first);
  while(cold.m.todo.size)cold.step(244);
  assert.equal(fingerprint(cold.m),all);
});

test('A direct arrival completes a partial approach, including a lamp repair received en route',t=>{
  const {step,repairs,m}=visit(t);
  step(270);
  step(265);
  assert.equal(m.approach.floors.length,2);
  const lamp=[...m.lights.items.values()].find(l=>l.id.startsWith('dot:')&&l.address<64*64*4);
  assert.ok(lamp);
  const light=[...m.lights.stagedCells.values()].flat().find(b=>b.item===lamp);
  const ray=()=>m.lights.trace({x:light.x,z:light.z,y:light.y-.4},{x:0,z:0,y:1},.6);
  assert.equal(ray(),null);
  const key='palac-light:'+lamp.id;
  repairs.notify(key,{off:true},{x:lamp.x,z:lamp.z});
  assert.ok(lamp.off);
  step(0);
  assert.ok(m.ready);
  assert.equal(m.lights.items.get(lamp.id),lamp);
  assert.equal(m.lights.power[lamp.address],0);
  repairs.notify(key,null,{x:lamp.x,z:lamp.z});
  assert.equal(m.lights.power[lamp.address],255);
  assert.equal(ray()?.box.item,lamp);
});

test('Leaving before publication releases hidden geometry and repair subscriptions',t=>{
  const {step,repairs,m,sim}=visit(t);
  step(272);
  const g=m.approach.floors[0].group.children[0].geometry;
  let disposed=0;
  g.addEventListener('dispose',()=>disposed++);
  step(1900);
  assert.equal(sim.palac,null);
  assert.equal(disposed,1);
  assert.equal(repairs.listeners.get('palac-light').size,0);
});

test('A pending print is optional, uses the current cache, and never shares an update with assembly',t=>{
  const first={isTexture:true},last={isTexture:true};
  const approach={busy:true,uploads:[first,first,last]};
  const cache={items:new Map()};
  const calls=[];
  const textures={map(c,source){
    calls.push(source);
    c.items.set(source,{free:()=>c.items.delete(source)});
    if(source===last)throw new RangeError('allocation failed');
  }};
  const send=()=>preparePalac({cache,textures},approach);
  send();
  assert.equal(approach.uploads.length,3);
  approach.busy=false;
  send();
  assert.equal(approach.uploads.length,2);
  send();
  assert.equal(calls.length,1);
  const warning=t.mock.method(console,'warn',()=>{});
  send();
  assert.equal(warning.mock.callCount(),1);
  assert.ok(cache.items.has(first));
  assert.ok(!cache.items.has(last));
  assert.equal(approach.uploads.length,0);
});
