import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { BikeSplash }=await import('../js/bike-splash.js');
const { SURF }=await import('../js/surfaces.js');
const { BIKES }=await import('../js/bikemodel.js');
const { basin }=await import('../js/puddles.js');
const { rainPool, poolDepth }=await import('../js/rain-pools.js');
const rain={rain:1,wet:1,snow:0};

// Find a depression wide enough for a whole wheelbase. No artificial
// water values, and no dependency on a particular street or city tile.
function patch(wet) {
  for (let x=2; x<116; x+=.5) {
    for (let z=2; z<116; z+=.5) {
      let fits=true;
      for (let j=-12; j<=12; j++) {
        const h=basin(x,z+j*.1,1);
        if (wet ? h<.624 : h>.51) { fits=false; break; }
      }
      if (fits) return {x,z};
    }
  }
  assert.fail('No matching patch');
}

const pool=patch(true), stone=patch(false);
function ride(id=SURF.cobble, start=pool, source='active') {
  const geo=new T.PlaneGeometry(120,120).rotateX(-Math.PI/2);
  geo.deleteAttribute('uv');
  geo.setAttribute('surf',new T.Uint8BufferAttribute([id,id,id,id],1));
  const deck=new T.Group().add(new T.Mesh(geo,new T.MeshBasicMaterial()));
  deck.position.set(60,0,60);
  const world={built:new Map([['0,0',deck]]),surfaceY:()=>({y:0,road:true})};
  const b={...start,y:0,heading:0,scale:.9,type:2,v:6};
  const bikes={room:{taken:new Map()}}, riders=[], routes=[];
  if (source==='active') bikes.active=b;
  if (source==='remote') { delete b.v; bikes.room.taken.set('peer',{near:true,cycle:b}); }
  if (source==='rider') riders.push(b);
  if (source==='route') { b.bike=true; routes.push(b); }
  const fx=new BikeSplash(new T.Scene());
  const step=(ds=.1,dt=1/60,weather=rain)=>{
    b.z-=ds;
    fx.update(dt,world,b,weather,false,bikes,riders,routes);
  };
  return {fx,b,step,world,live:()=>fx.particles.slice(0,fx.n)};
}

test('both scaled contact patches independently throw water to either side and leave ripples',()=>{
  for (const [type,B] of BIKES.entries()) {
    const {fx,b,step,live}=ride();
    b.type=type;
    step(0);
    assert.equal(fx.n,0);
    step();
    for (const offset of [B.frontF,B.rearF]) {
      const jets=live().filter(q=>Math.abs(q.z-(b.z-offset*b.scale))<1e-6);
      assert.ok(jets.some(q=>q.ring) && jets.some(q=>q.vx>0) && jets.some(q=>q.vx<0));
    }
    assert.equal(fx.mesh.geometry.instanceCount,fx.n);
    step(0,.5);
    assert.equal(fx.n,0);
    assert.equal(fx.mesh.visible,false);
  }
});

test('dry, covered, airborne, stationary and discontinuous poses do not emit',()=>{
  for (const c of ['dry','stone','grass','covered','unknown','air','raised','stop','frozen','jump','motor','snow']) {
    const {fx,b,step,world}=ride(c==='grass'?SURF.grass:SURF.cobble,c==='stone'?stone:pool);
    if (c==='covered') world.stores={covered:()=>true};
    if (c==='unknown') world.built.clear();
    if (c==='air') b.air=1;
    if (c==='raised') b.y=.13;
    if (c==='stop') b.v=0;
    if (c==='motor') b.type=4;
    step(0);
    step(c==='jump'?6:c==='frozen'?0:.1,1/60,c==='dry'?null:c==='snow'?{wet:1,rain:0,snow:1}:rain);
    assert.equal(fx.n,0,c);
  }
});

test('a pedestrian bridge can be wet even when the motor road query finds the riverbed',()=>{
  const {step,fx,world,b,live}=ride();
  const deck=world.built.get('0,0');
  deck.position.y=b.y=8.75;
  world.surfaceY=()=>({y:0,road:false});
  step(0); step();
  assert.ok(fx.n>0);
  assert.ok(live().every(q=>Math.abs(q.y-b.y)<.001));
  const below=ride();
  below.world.built.get('0,0').position.y=8.75;
  below.step(0); below.step();
  assert.equal(below.fx.n,0);
});

test('an elevated front patch cannot spray, slow riders throw less water and other riders participate',()=>{
  const front=ride();
  front.b.pitch=.16;
  front.step(0); front.step();
  assert.ok(front.fx.n>0);
  assert.ok(front.live().every(q=>q.z>front.b.z));
  const count=(speed,source)=>{
    const {fx,step,b}=ride(SURF.paving,pool,source);
    if (source!=='remote') b.v=speed;
    step(0);
    step(.1,.1/speed);
    return fx.n;
  };
  assert.ok(count(8,'active')>count(1,'active'));
  for (const source of ['remote','route','rider']) assert.ok(count(6,source)>0);
});

test('a surveyed deep pool emits from its waterline even over grass',()=>{
  const {world,b,step,live,fx}=ride(SURF.grass);
  world.terrain={heightAt:()=>0};
  let site;
  for (let i=0;i<5;i++) for (let j=0;j<5;j++) {
    const p=rainPool(world,i,j);
    if (p && p.peak>(site?.peak??0)) site=p;
  }
  assert.ok(site);
  b.x=site.left+site.step*(site.n-1)/2;
  b.z=site.top+site.step*(site.n-1)/2;
  step(0); step();
  assert.ok(fx.n);
  for (const q of live()) {
    assert.ok(q.y>.01);
    assert.ok(Math.abs(q.y-poolDepth(world,q.x,q.z,0,0))<1e-8);
  }
  step(.1,1/60,null);
  assert.equal(fx.mesh.visible,false);
});
