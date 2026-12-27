import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));

const T = await import('three');
const { SURF } = await import('../js/surfaces.js');
const { rainPool, drawdown, poolDepth } = await import('../js/rain-pools.js');
const { rainDrag, trafficRainDrag } = await import('../js/rain-drag.js');
const { poolMesh } = await import('../js/webgpu/rain-pools.js');
const { climate } = await import('../js/climate.js');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const { RainTyres } = await import('../js/rain-tyres.js');
const { ShoeSurface } = await import('../js/footsteps/surface.js');
const storm={wet:1,rain:1,snow:0}, light={...storm,rain:.18};
const zero=()=>0;

function field(id=SURF.asphalt) {
  const built=new Map(), city={chunkIndex:new Map()};
  const road=id===SURF.asphalt;
  for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
    const g=new T.PlaneGeometry(120,120).rotateX(-Math.PI/2);
    g.deleteAttribute('uv');
    g.setAttribute('surf',new T.Uint8BufferAttribute([id,id,id,id],1));
    const group=new T.Group().add(new T.Mesh(g,new T.MeshBasicMaterial()));
    group.position.set(i*120+60,0,j*120+60);
    built.set(i+','+j,group);
  }
  return {built,city,terrain:{heightAt:zero},heightAt:zero,supportY:zero,
    surfaceY:()=>({y:0,road}),collide:()=>false};
}

function deepest(world) {
  let best;
  for (let i=-5;i<10;i++) for (let j=-5;j<10;j++) {
    const p=rainPool(world,i,j);
    if (!p || p.peak<=(best?.peak??0)) continue;
    const x=p.left+p.step*(p.n-1)*.5, z=p.top+p.step*(p.n-1)*.5;
    best={p,x,z,i,j,peak:p.peak};
  }
  return best;
}

test('storm water grows and retreats at fixed sites, including negative world coordinates', t=>{
  const w=field();
  const levels=[0,.18,.5,.75,1].map(rain=>drawdown({...storm,rain}));
  assert.ok(levels.every((v,i)=>!i || v<=levels[i-1]));
  assert.ok(drawdown({rain:1,wet:1,snow:1})>=.30 && drawdown({rain:0,wet:.22})>=.30);
  assert.ok(drawdown({...storm,snow:.48})<.12);
  const counts=levels.map(()=>0);
  let large=0;
  for(let i=-5;i<10;i++) for(let j=-5;j<10;j++) {
    const pool=rainPool(w,i,j);
    if(!pool) continue;
    assert.equal(rainPool(w,i,j,false),pool);
    if(pool.peak>.16) large++;
    for(const depth of pool.capacities) levels.forEach((v,k)=>{if(depth-v>.01) counts[k]++;});
  }
  assert.ok(large>0 && large<50);
  assert.ok(counts[4]>counts[3] && counts[3]>counts[2] && counts[2]>counts[0]);
  t.diagnostic(JSON.stringify({large,sites:225,counts}));
});

test('WebGPU mesh and tyre depth agree across both triangle halves during drawdown',()=>{
  const w=field(SURF.meadow);
  const {p}=deepest(w);
  const mesh=poolMesh(p);
  assert.equal(mesh,poolMesh(p));
  const {index,attributes:{position,uv}}=mesh.geometry;
  let wet=0, retreat=0;
  for(let k=0;k<index.count;k+=3) {
    const a=index.getX(k), b=index.getX(k+1), c=index.getX(k+2);
    const at=f=>.2*f(a)+.3*f(b)+.5*f(c);
    const x=mesh.position.x+at(i=>position.getX(i)), z=mesh.position.z+at(i=>position.getZ(i));
    for (const loss of [0,.072]) {
      const expected=at(i=>uv.getY(i))-loss;
      const actual=poolDepth(w,x,z,0,loss);
      assert.ok(Math.abs((expected>.004 ? expected : 0)-actual)<1e-5);
      if (actual>0) {
        assert.ok(Math.abs(at(i=>position.getY(i))-loss-actual)<1e-5);
        loss ? retreat++ : wet++;
      }
    }
  }
  assert.ok(wet>retreat && retreat>20);
});

test('grass water reaches shoes and spray, excludes roofs, flooded parcels, slopes and other decks',()=>{
  const w=field(SURF.grass);
  const {x,z,i,j}=deepest(w);
  assert.ok(poolDepth(w,x,z,0,0)>.12);
  assert.equal(poolDepth(w,x,z,1,0),0);
  assert.equal(new ShoeSurface().at(w,{y:0},{x,z},storm,null,1),'water');
  const tyres=new RainTyres(new T.Scene(),()=>{});
  const car={x,z,y:0,speed:14,heading:0,wid:2,len:4};
  tyres.update(.02,w,car,car,[],storm,false);
  car.z-=.28;
  tyres.update(.02,w,car,car,[],storm,false);
  assert.ok(tyres.spray.n && tyres.spray.drops[0].floor>.04);
  const key=Math.floor(x/120)+','+Math.floor(z/120);
  for (const tag of ['buildings','water','pools']) {
    const other=field(SURF.grass);
    other.city.chunkIndex.set(key,{[tag]:[{o:[[x-12,z-12],[x+12,z-12],[x+12,z+12],[x-12,z+12]]}]});
    assert.equal(poolDepth(other,x,z,0,0),0,tag);
  }
  for (const tag of ['rails','roads']) {
    const other=field();
    other.city.chunkIndex.set(key,{[tag]:[{p:[[x,z-20],[x,z+20]],br:tag==='roads'}]});
    assert.equal(poolDepth(other,x,z,0,0),0,tag);
  }
  w.built.delete(key);
  assert.equal(poolDepth(w,x,z,0,0),0);
  const slope=field();
  slope.terrain.heightAt=(a,b)=>.12*(a-x);
  assert.ok(!rainPool(slope,i,j));
  const inside=field();
  inside.stores={covered:()=>true};
  assert.ok(!rainPool(inside,i,j));
  for (const id of [SURF.ballast,SURF.forest,SURF.farm,SURF.gravel]) assert.ok(!rainPool(field(id),i,j));
});

test('one wet wheel gives a softer impulse than four, air and another deck give none',()=>{
  const w=field(), {x,z}=deepest(w);
  function drag(corners,air=0,y=0,mass=1.45) {
    const wheels=Array.from({length:4},(_,i)=>({x,z,y,dx:0,dz:.4,id:SURF.asphalt,track:{},
      v:0,up:1,across:.5,grounded:i<corners}));
    const car={speed:12,_lat:-4,_ride:{wheels},air};
    rainDrag(car,w,.04,storm,mass);
    assert.ok(Math.abs(car.speed+3*car._lat)<1e-10);
    return car.speed;
  }
  assert.equal(drag(4,1),12);
  assert.equal(drag(0),12);
  assert.ok(drag(4)<drag(1) && drag(1)<12);
  assert.ok(drag(4,0,0,10)>drag(4));
  assert.ok(drag(4,0,3)>11.97);
  Object.assign(climate,storm);
  const traffic={x,z,len:4,wid:2,speed:14,heading:0};
  trafficRainDrag(traffic,w,3,.04,1.45);
  assert.equal(traffic.speed,14);
  trafficRainDrag(traffic,w,0,.04,1.45);
  assert.ok(traffic.speed<13.7);
  Object.assign(climate,{rain:0,snow:0,wet:0});
});

test('four tyres slow the driven car more in the centre than at the edge, with comparable 20–120 Hz passes',t=>{
  const w=field(), {x,z,p}=deepest(w);
  const {len,wid}=kindOf('octavia');
  const pass=(hz,rain,offset=0)=>{
    Object.assign(climate,{...storm,rain});
    const car={kind:'octavia',x:x+offset,z:z+10,y:0,heading:0,steer:0,speed:60/3.6,len,wid};
    let min=car.speed;
    for(let i=0;i<8*hz && car.z>z-10;i++) {
      driveStep(car,{gas:1},1/hz,w);
      min=Math.min(min,car.speed);
    }
    assert.ok(car.z<=z-10 && min>0 && Math.abs(car.x-x-offset)<.001);
    return min*3.6;
  };
  const speeds=[20,60,120].map(hz=>pass(hz,1));
  const edge=pass(60,1,p.step*(p.n-1)*.46), drizzle=pass(60,light.rain);
  assert.ok(speeds[1]<40 && drizzle>55 && edge>speeds[1]+10);
  assert.ok(Math.max(...speeds)-Math.min(...speeds)<2.5);
  t.diagnostic(JSON.stringify({x,z,peak:p.peak,speeds,edge,drizzle}));
  for (const gas of [1,-1]) {
    Object.assign(climate,storm);
    const car={kind:'octavia',x,z,y:0,heading:0,steer:0,speed:0,len,wid};
    for(let i=0;i<150;i++) driveStep(car,{gas},1/60,w);
    assert.ok(gas*car.speed>2 && gas*(z-car.z)>6);
  }
  Object.assign(climate,{rain:0,snow:0,wet:0});
});
