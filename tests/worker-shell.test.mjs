import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { CityWorld } = await import('../js/city.js');

function city() {
  return Object.assign(Object.create(CityWorld.prototype),{
    workersFirst:true, terrain:{ready:()=>true}, built:new Map(), _inflight:new Map(),
    pool:{free:()=>0, ready:1, slow:false, dead:false},
    _pumpBuild(){ this.pumped=true; },
  });
}
const request = (w, lod='shell', fx=53, fz=5) => w._startBuild('47,-4',47,-4,lod,0,fx,fz,10);

test('busy mesher takes the original forest shell as soon as it is free',()=>{
  const w=city();
  assert.equal(request(w),false);
  assert.equal(w._inflight.size,0);
  const job={};
  w.pool.free=()=>1;
  w.pool.submit=(world,x,z,lod)=>{
    assert.equal(world,w);
    assert.deepEqual([x,z,lod],[47,-4,'shell']);
    return job;
  };
  assert.equal(request(w),true);
  assert.equal(w._inflight.get('47,-4').job,job);
  assert.equal(w.pumped,undefined);
});

test('boot, urgent holes, terrain, and unavailable or slow meshers still make progress',()=>{
  for (const change of [{workersFirst:false},{pool:null},{pool:{dead:true}},
    {pool:{ready:0}},{pool:{slow:true}},{pool:{free:()=>1,submit:()=>null}}]) {
    const w=city();
    if (change.pool) Object.assign(w.pool,change.pool);
    else Object.assign(w,change);
    assert.equal(request(w),true);
    assert.ok(w.pumped);
  }
  assert.equal(request(city(),'shell',48,-3),true);
  assert.equal(request(city(),'ground'),true);
  assert.equal(request(city(),'full'),false);
});
