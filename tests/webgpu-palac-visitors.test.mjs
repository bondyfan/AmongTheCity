import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { BASE,worldAt } from '../js/palac/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { installDummies }=await import('../js/characters/dummy.js');
const { streamPalac }=await import('../js/palac/world.js');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { VENUE,venueOf }=await import('../js/webgpu/venue-data.js');
const { GARMENT }=await import('../js/webgpu/garments.js');

test('Palác visitors take the live hall light through both LODs, only inside the doors',t=>{
  installDummies();
  const scene=new T.Scene(),player={pos:worldAt(166,10),y:BASE};
  const world={scene,terrain:{ready:()=>true},surfaceY:()=>({y:220}),heightAt:()=>220};
  const sim=world.interiors={scene,world,city:{buildings:[{n:'Palác Pardubice'}]},prefetch:true};
  t.after(()=>sim.palac?.dispose());
  do {streamPalac(sim,player.pos);} while(sim.palac.todo.size);
  const {visitors,k}=sim.palac;
  const atlas=venueOf(null,k.materials.hall).uniforms.mallLights;
  assert.ok(atlas.value.image.width>1);

  // Follow one carrier bag across the Masarykovo náměstí entrance.
  const slot=visitors.slots.get('foyer-2');
  visitors.slots=new Map([[slot.id,slot]]);
  function advance(time,night) {
    visitors.clock=()=>time;
    sim.palac.advance(1/60,player,night);
  }
  advance(1234,1);
  const person=visitors.people.get(slot.id), body=person.parts.cluster;
  const bag=person.parts.handR.children.find(m=>m.isMesh);
  const profile=m=>venueOf(m,m.material);
  assert.ok(slot.u>171);
  assert.equal(profile(body),null);
  assert.equal(profile(bag),null);

  advance(1238,1);
  assert.ok(slot.u<171);
  assert.equal(profile(body).profile,'gallery-visitor');
  assert.equal(profile(bag),profile(body));
  assert.equal(profile(new T.Mesh(body.geometry,body.material)),null);
  assert.equal(body.material.emissiveMap,null);
  const draws=new SceneDraws();
  const a=draws.instances;
  a[23]=-42;
  a[27]=GARMENT;
  a[33]=8;
  const draw={first:0,count:1};
  draws.boneCount=0;
  draws.venues.pack(draws,draw,body,profile(body),STRIDE,data=>data);
  assert.equal(draw.kind,VENUE);
  assert.equal(draw.layer,atlas.value);
  assert.deepEqual([...a.slice(20,25)],[0,0,0,-42,17]);
  assert.equal(a[27],GARMENT);
  assert.equal(a[33],8);

  person.setLod('far');
  const far=person.group.children.find(m=>m.isInstancedMesh);
  advance(1239,0);
  assert.equal(profile(far).uniforms.mallLights,atlas);
  advance(1234,1);
  assert.equal(profile(far),null);
  assert.equal(profile(body),null);
  assert.equal(profile(bag),null);
});
