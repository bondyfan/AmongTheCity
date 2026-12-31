import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { CityWorld } = await import('../js/city.js');
const { initOrtho } = await import('../js/ortho.js');
const { roadDemand, roadReady } = await import('../js/road-demand.js');
const { routeCells, holdStream, prepareStream } = await import('../dev/stream-ready.js');

const eye = {x: 41,z: 53};
function fixture() {
  const built = new Map(), jobs = [], cell = owner => ({roads:[{_home:owner}]});
  for (let x=-2;x<=2;x++) for (let z=-2;z<=2;z++) built.set(x+','+z,new THREE.Group());
  const grid = () => ({ensure(){}, grids:new Map([['0,0',{}]])});
  const w = Object.assign(Object.create(CityWorld.prototype),{
    scene:new THREE.Scene(), built, mats:{}, jobs, viewChunks:2,shellChunks:0,farChunks:0,
    _px:new Map(), _inflight:new Map(), _stale:new Set(), queue:[], edgeX:eye.x,edgeZ:eye.z,
    _detail:new Map([...built.keys()].map(k=>[k,'full'])),
    pool:{free:()=>1,submit(w,cx,cz){const job={cx,cz,done:false}; jobs.push(job);return job;},
      finish:()=>({group:new THREE.Group()})},
    terrain:{...grid(),tile:4800,ready:()=>true,_conformed:new Set(['0,0'])},
    canopy:grid(),ground:grid(),
    city:{tile:4800,chunkIndex:new Map([['-2,-2',cell('-9,-9')],['0,0',cell('8,0')],['2,2',cell('10,3')]]),
      evictHolds:[], ensureTiles:async()=>{}},
  });
  w._roadPlan = roadDemand(w,eye);
  return w;
}

test('the first crossing is urgent after a warp, independent of the order of owners',()=>{
  const w=fixture();
  w.queue.push('2,2');
  w._sweepFarRibbons(eye,Infinity);
  assert.deepEqual(w.jobs.map(j=>j.cx),[8]);
  assert.equal(w.readyFull(eye),false);
  assert.equal(w._ribbonDue,true);
  w.queue.length=0;
  w._sweepFarRibbons(eye,Infinity);
  assert.equal(w.jobs.length,3);
  assert.equal(w.readyFull(eye),false);
  for(const j of w.jobs) j.done=true;
  w._landRibbons();
  assert.equal(w.readyFull(eye),true);
  w._detail.set('0,0','shell');
  assert.equal(w.readyFull(eye),false);
});

test('queued owners continue next frame and stale replacements keep the old road until landing',()=>{
  const w=fixture();
  w._sweepFarRibbons(eye,Infinity);
  assert.equal(w.jobs.length,2);
  assert.equal(w._ribbonDue,true);
  w._sweepFarRibbons(eye,Infinity);
  assert.equal(w.jobs.length,3);
  for(const job of w.jobs) job.done=true;
  w._landRibbons();
  const first=w._farRibbons.get('8,0');
  w._requeueCells(['8,0']);
  assert.equal(roadReady(w,'8,0'),false);
  w._sweepFarRibbons(eye,Infinity);
  assert.equal(first.parent,w.scene);
  assert.equal(w.readyFull(eye),false);
  w.jobs.at(-1).done=true;
  w._landRibbons();
  assert.equal(first.parent,null);
  assert.equal(w.scene.children.length,3);
  assert.equal(w.readyFull(eye),true);
});

test('a route covers both sides of the origin and retains a short diagonal crossing',()=>{
  const cells=routeCells([{x:-1,z:-2},{x:241,z:240}],0,1,1);
  assert.equal(cells.get('-1,-1').lod,'full');
  assert.equal(cells.get('0,-1').lod,'full');
  assert.equal(cells.get('1,0').lod,'full');
  assert.equal(cells.get('2,2').lod,'full');
  assert.equal(cells.get('3,2').lod,'shell');
  assert.equal(cells.get('4,2').lod,'ground');
});

test('holding a route checks stale cells, plot rebuilds, far uploads and abort cleanup',async()=>{
  const w=fixture(), signal=new AbortController();
  w.viewChunks=0;
  w.city.chunkIndex.clear();
  w.gardens={ranks:new Map(),queue:[],live:new Map()};
  w.terrain.hasGrid=k=>k==='0,0';
  const p={mesh:{visible:true},grid:w.terrain.grids.get('0,0'),ver:0,tex:{image:{}},mat:{}};
  const a={world:w,player:{pos:eye},game:{},farTerrain:{
    group:{visible:true},patches:new Map([['0,0',p]]),photos:true,_flying:0,
  }};
  const h=holdStream(a,{view:0,signal:signal.signal});
  w._roadPlan=roadDemand(w,eye);
  await new Promise(resolve=>setImmediate(resolve));
  w._stale.add('0,0');
  assert.deepEqual(h.status().missing,['0,0']);
  w._stale.clear();
  assert.deepEqual(h.status().pending,['plots','farPhoto/0,0']);
  w.gardens.ranks=new Map();
  w.gardens.queue.push({});
  p.mat.map=p.tex;
  assert.equal(h.status().ready,false);
  w.gardens.queue.length=0;
  assert.equal(h.status().ready,true);
  p.tex={image:null};
  assert.deepEqual(h.status().failed,['farPhoto/0,0']);
  signal.abort();
  h.release();
  assert.equal(w._streamHold,undefined);
  assert.equal(w.city.evictHolds.length,0);
  await assert.rejects(prepareStream(a,{view:0}),/farPhoto/);
  assert.equal(w.city.evictHolds.length,0);
});

test('the real ortho cache distinguishes a placeholder, decode, upload and an unavailable tile',async t=>{
  const requests=[];
  t.mock.method(THREE.TextureLoader.prototype,'load',(url,ok,progress,fail)=>{
    const tex=new THREE.Texture();
    requests.push({url,ok,fail,tex});
    return tex;
  });
  const ortho=initOrtho();
  ortho.setFocus(2500,0);
  ortho.plan(0,0);
  requests[0].ok();
  ortho.pump();
  const hold=ortho.holdTiles(new Map([['0,0',{cx:0,cz:0}],['4,0',{cx:4,cz:0}]]),[eye]);
  assert.equal(ortho.tierOf(0,0),2400);
  assert.equal(hold.status().pending.length,2);
  assert.ok(ortho.pendingInView(eye,4));
  assert.ok(!ortho.pendingInView({x:-3000,z:1000},4));
  const {mat}=ortho.plan(0,0);
  assert.equal(mat.map,requests[0].tex);
  let done;
  requests[1].tex.image={decode:()=>new Promise(resolve=>{done=resolve;})};
  requests[1].ok();
  requests[2].fail();
  assert.equal(hold.status().pending.length,1);
  done();
  await Promise.resolve();
  assert.equal(hold.status().pending.length,1);
  assert.ok(ortho.pendingInView(eye,4));
  ortho.pump();
  assert.ok(!ortho.pendingInView(eye,4));
  assert.equal(mat.map,requests[1].tex);
  assert.deepEqual(hold.status(),{total:2,pending:[],failed:['1,0@2400']});
  hold.release();
  assert.equal(ortho.tierOf(0,0),512);
});
