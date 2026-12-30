import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const {garageVisit} = await import('../js/welcome/story/m7/garage.js');
const {mount,start} = await import('../js/welcome/story/m7/return.js');
const {bridgeLines} = await import('../js/welcome/story/m7/bridge-lines.js');
const {lines} = await import('../js/welcome/story/m7/lines.js');
const {garage} = await import('../js/welcome/story/m7/route.js');
const {pointInPolygon} = await import('../js/geo.js');
const {installDummies} = await import('../js/characters/dummy.js');
installDummies();

function rig(t,entry=mount,legacy=false) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(67,16/9,.17,10000);
  const car = Object.freeze({kind:'golf',x:start.x-2,z:start.z});
  const player = {mesh:new T.Group(),pos:{x:garage.x,z:garage.z-1.6},inCar:null};
  scene.add(player.mesh);
  const original = player.mesh;
  const state = Object.freeze({next:Object.freeze({past:2,story:Object.freeze({through:9,ending:'save'}),
    ...(!legacy && {transfer:'done'})})});
  const ctx = {active:true,scene,camera,player,world:{heightAt:()=>9},game:{car:null},
    state,parked:Object.freeze([car]),camReset(){}};
  const heard = [];
  let voice, result, visit;
  const mission = {
    target(p) { result.target=p; },
    hint(hint) { result.hint=hint; },
    say(id,who,words,done) {
      assert.deepEqual(bridgeLines[id] ?? lines[id],[who,words]);
      assert.ok(!voice);
      const token = voice = {id,done};
      heard.push(id);
      return {stop(){ if (voice===token) voice=null; }};
    },
    complete(...args) { assert.deepEqual(args,[]); result.calls++; },
    fail(reason) { assert.fail(reason); },
  };
  function tick(dt=1/30) {
    visit.update(dt);
    visit.afterCamera(dt);
  }
  function begin() {
    result={calls:0};
    visit=entry(ctx,mission);
    tick();
  }
  function finish() {
    assert.ok(voice);
    const {done}=voice;
    voice=null;
    done();
    tick();
  }
  function clean() {
    visit.dispose();
    visit.dispose();
    assert.ok(!voice);
    assert.deepEqual(scene.children,[original]);
    assert.equal(player.mesh,original);
    assert.equal(ctx.state,state);
    assert.equal(ctx.parked[0],car);
    assert.equal(camera.fov,67);
    assert.equal(camera.near,.17);
  }
  begin();
  t.after(()=>visit.dispose());
  return {ctx,car,heard,begin,tick,finish,clean,use:()=>visit.use(),get result(){return result;},get voice(){return voice;}};
}

test('return marker and approach to the striped door are outside the mapped buildings',()=>{
  const data = readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url));
  const {buildings} = decodeMap(gunzipSync(data));
  assert.equal(start.x,garage.x);
  assert.ok(start.z<garage.z-2.85 && garage.z-start.z<8);
  assert.match(start.label,/Na Staré poště/);
  assert.equal(start.h,Math.PI);
  for (let z=start.z;z<garage.z-.6;z+=.2)
    assert.ok(!buildings.some(b=>pointInPolygon(start.x,z,b.o)),String(z));
});

test('return after 7B and replay show the Mercedes, keep the avatar and only signal completion once',t=>{
  const r=rig(t);
  const {player,camera,game,scene}=r.ctx;
  for (const aspect of [16/9,9/16]) {
    camera.aspect=aspect;
    player.inCar=game.car=r.car;
    r.tick();
    assert.match(r.result.hint,/Vystup/);
    assert.equal(r.use(),false);
    assert.equal(player.inCar,r.car);
    player.inCar=game.car=null;
    r.tick();
    assert.match(r.result.hint,/Zaklepej/);
    assert.equal(r.use(),true);
    r.tick();
    assert.equal(r.result.target,null);
    assert.match(r.result.hint,/Současnost/);
    r.finish();
    assert.match(r.result.hint,/017/);
    const paper=scene.getObjectByName('M7 · Mercedes 017');
    camera.updateMatrixWorld();
    const tag=paper.localToWorld(new T.Vector3(.067,-.02,0)).project(camera);
    assert.ok(Math.abs(tag.x)<.35 && Math.abs(tag.y)<.45 && Math.abs(tag.z)<1);
    assert.ok(r.use());
    r.finish();
    assert.equal(r.voice.id,'buyer');
    r.finish();
    assert.equal(r.voice.id,'findhim');
    assert.equal(r.result.calls,0);
    r.finish();
    r.tick(60);
    assert.equal(r.result.calls,1);
    assert.equal(r.use(),false);
    assert.deepEqual(player.pos,{x:garage.x,z:garage.z-1.6});
    r.clean();
    if (aspect>1) r.begin();
  }
  assert.deepEqual(r.heard,['villa','tags','buyer','findhim','villa','tags','buyer','findhim']);
});

test('pause, walking away and a stale callback cannot advance a cancelled return',t=>{
  const r=rig(t);
  assert.ok(r.use());
  r.tick();
  r.ctx.active=false;
  r.finish();
  r.tick(50);
  assert.equal(r.use(),false);
  assert.deepEqual(r.heard,['villa']);
  assert.equal(r.ctx.camera.fov,67);
  r.ctx.active=true;
  r.tick();
  const old=r.voice;
  assert.equal(old.id,'tags');
  r.ctx.player.pos.z-=8;
  r.tick();
  assert.equal(r.voice,null);
  assert.equal(r.result.target,garage);
  assert.equal(r.use(),false);
  r.ctx.player.pos.z=garage.z-1.6;
  r.tick();
  assert.ok(r.use());
  old.done();
  r.tick();
  assert.equal(r.voice.id,'villa');
  const late=r.voice;
  r.clean();
  late.done();
  r.tick(90);
  assert.equal(r.result.calls,0);
});

test('a driver who has never been to Přelouč asks about the man with the case',t=>{
  const r=rig(t,garageVisit,true);
  assert.ok(r.use());
  r.tick(1.4);
  r.finish();
  r.finish();
  assert.ok(r.use());
  r.finish();
  assert.deepEqual(r.heard,['case','three','third','origin']);
  r.clean();
});

test('photo inspection waits for E, the title pauses behind the phone and cancellation restores the lens',t=>{
  const r=rig(t,garageVisit);
  const before = document.createElement;
  const attached = new Set();
  document.body = {append(node){ attached.add(node); }};
  document.createElement = tag => tag==='canvas' ? before(tag) : {
    style:{},append(...children){this.children=children;},remove(){attached.delete(this);},
  };
  t.after(()=>{document.createElement=before;delete document.body;});
  assert.ok(r.use());
  r.tick(1.4);
  r.finish();
  r.finish();
  r.tick(50);
  assert.deepEqual(r.heard,['case','three']);
  assert.ok(r.use());
  for(let i=0;i<5;i++) r.finish();
  assert.deepEqual(r.heard.slice(2),['herken','wherefrom','together','trouble','origin']);
  r.tick(3.21);
  r.tick(1);
  const [veil]=attached;
  const [title]=veil.children;
  assert.deepEqual(title.children.map(n=>n.textContent),['KOLÍN','O DVA TÝDNY DŘÍVE']);
  assert.equal(title.style.opacity,'1');
  r.ctx.active=false;
  r.tick(30);
  assert.equal(veil.style.visibility,'hidden');
  r.ctx.active=true;
  r.tick(.2);
  assert.equal(veil.style.visibility,'visible');
  assert.equal(r.result.calls,0);
  r.clean();
  assert.equal(attached.size,0);
  r.tick(20);
  assert.equal(r.result.calls,0);
});
