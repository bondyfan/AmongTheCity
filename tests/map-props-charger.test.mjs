import test from 'node:test';
import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';

register(new URL('./three-alias.mjs',import.meta.url));
// Expose the private production sink and seed only in this test process.
const hooks = registerHooks({
  load(url,context,next) {
    const r = next(url,context);
    if (!url.endsWith('/js/meshes.js')) return r;
    return {...r,source:Buffer.from(r.source)+'\nexport { TriSink, rnd };'};
  }
});
const {TriSink,rnd,standingOn} = await import('../js/meshes.js');
hooks.deregister();
const {Color} = await import('three');
const {draw} = await import('../js/map-props/charger.js');
const {lead} = await import('../js/map-props/charger/lead.js');
const {DecoSink} = await import('../js/propkit.js');
const {furnitureInto} = await import('../js/furniture.js');
const {chunkKey,loadCity} = await import('../js/geo.js');
const {Terrain} = await import('../js/terrain.js');
const {fetchGrid} = await import('../js/mapgrid.js');
const {lotStalls,lotClass,STALL} = await import('../js/parkinglots.js');
const {mapDraw} = await import('../js/map-props/registry.js');
const {chunkSpec,applySpec} = await import('../js/chunkspec.js');
const {makeWorkerState,handleMessage} = await import('../js/meshworker.js');

const col = hex => new Color(hex).toArray();
const rndAt = (x,z,i) => rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
const flat = {heightAt:()=>221};
const rectangle = (x,z,w,d) => [[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
function model({x=50,z=50,h=0,roll=.1,meta,cell={},terrain=flat,deco=null,a}={}) {
  const sink = new TriSink(), f = {p:[[x,z]],k:'charger',meta,a};
  const c = {...cell,furniture:[...(cell.furniture??[]),f]};
  draw(sink,x,terrain.heightAt(x,z),z,h,col,deco,i=>i ? .21 : roll,false,f,c,terrain);
  return sink;
}

function points(sink) {
  const p = [];
  for (let i=0; i<sink.pos.length; i+=3) p.push(sink.pos.slice(i,i+3));
  return p;
}

test('three repeatable station silhouettes, outward display, real TriSink and optional night lens',()=>{
  assert.equal(draw.length,12);
  const h = 1.17;
  for (const [roll,height] of [[.1,1.55],[.52,1.83],[.88,2.04]]) {
    const deco = new DecoSink(), sink = model({roll,h,deco});
    const geo = sink.geo(), p = points(sink);
    assert.ok(p.length>0 && p.length/3<800);
    assert.equal(sink.fixed.length,0);
    assert.equal(geo.attributes.surf.count,p.length);
    assert.equal(geo.attributes.uv.count,p.length);
    assert.deepEqual(model({roll,h}).pos,sink.pos);
    assert.deepEqual(model({roll,h}).col,sink.col);
    for (const a of Object.values(geo.attributes)) assert.ok(a.array.every(Number.isFinite));
    for (let i=0; i<sink.nrm.length; i+=3)
      assert.ok(Math.abs(Math.hypot(...sink.nrm.slice(i,i+3))-1)<1e-6);
    assert.ok(Math.abs(Math.max(...p.map(v=>v[1]))-221-height)<1e-6);
    assert.ok(Math.abs(Math.min(...p.map(v=>v[1]))-220.9)<1e-6);
    assert.ok(p.every(([x,,z])=>Math.hypot(x-50,z-50)<.56));
    assert.equal(deco.uv.length,12);
    assert.ok(deco.uv.every(t=>t>0 && t<1));
    assert.ok(deco.nrm[0]*Math.sin(h)+deco.nrm[2]*Math.cos(h)>.999);
    const glass = col(0x183a4b);
    const id = sink.col.findIndex((v,i)=>i%3===0 && glass.every((t,j)=>t===sink.col[i+j]));
    assert.ok(id>=0 && sink.nrm[id]*Math.sin(h)+sink.nrm[id+2]*Math.cos(h)>.999);
    geo.dispose();
  }
  assert.notDeepEqual(model({meta:{operator:'ČEZ'}}).col,model({meta:{operator:'PRE'}}).col);
});

test('each cable forms a continuous loop, with both ends seated and clear of the pavement',()=>{
  for (const side of [-1,1]) for (const drop of [.36,.47]) {
    const sink = new TriSink();
    lead(sink,(x,y,z)=>[x,y,z],col,side,.33,.18,1.13,drop,0xd32721);
    const p = points(sink);
    assert.ok(Math.min(...p.map(v=>v[1]))>.32);
    assert.ok(Math.max(...p.map(v=>v[0]*side))>.46);
    const edges = new Map();
    for (let i=0;i<p.length;i+=3) for (let j=0;j<3;j++) {
      const a=p[i+j], b=p[i+(j+1)%3], k=[a,b].sort().join('/');
      const edge=edges.get(k) ?? {a,b,n:0};
      edge.n++;
      edges.set(k,edge);
    }
    const ends = [...edges.values()].filter(e=>e.n===1);
    assert.equal(ends.length,12);
    for (const {a,b} of ends) for (const [x,,z] of [a,b])
      assert.ok(Math.abs(x)<.33 && z<.18);
    assert.ok([...edges.values()].every(e=>e.n<=2));
  }
});

test('indoor or inaccessible positions stay empty, open courtyards and high canopies remain usable',()=>{
  const o = rectangle(44,44,12,12);
  for (const meta of [{indoor:'yes'},{location:'underground'},{building:'garage'}])
    assert.equal(model({meta}).mark(),0);
  for (const cell of [
    {buildings:[{o}]}, {water:[{o}]}, {buildings:[{o:rectangle(50.2,45,3,7)}]},
    {barriers:[{p:[[46,50],[55,50]]}]}, {trees:[{p:[[50.1,50]]}]},
    {roads:[{p:[[40,50],[60,50]],d:1,w:4}]}, {roads:[{p:[[40,50],[60,50]],t:'footway',w:2}]},
    {rails:[{p:[[40,51],[60,51]]}]}, {furniture:[{p:[[50,50.9]],k:'bench'}]},
  ]) assert.equal(model({cell}).mark(),0);
  assert.equal(model({terrain:{heightAt:x=>221+x}}).mark(),0);
  assert.ok(model({cell:{buildings:[{o,i:[rectangle(46,46,8,8)]},{o,y:4.5}]}}).mark());
});

test('a widened road pushes the charger out on its own side only, without invading a footway',()=>{
  const road = {p:[[20,47],[85,47]],d:1,w:6,t:'residential',_len:65,pk:[4,4]};
  const cell = {roads:[road]};
  const deco = new DecoSink();
  const sink = model({cell,deco,h:Math.PI,a:180});
  assert.ok(sink.mark());
  assert.ok(points(sink).every(([,,z])=>z>50.25 && z<51.2));
  assert.ok(deco.nrm[2]<-.999);
  cell.roads.push({p:[[30,51],[75,51]],t:'footway',w:2});
  assert.equal(model({cell}).mark(),0);
});

function checkStalls(sink, lots) {
  let gap = Infinity;
  for (const lot of lots) for (const st of lotStalls(lot)) {
    const c = Math.cos(st.h), s = Math.sin(st.h);
    for (let i=0;i<sink.pos.length;i+=3) {
      const x = sink.pos[i]-st.x, z = sink.pos[i+2]-st.z;
      const u = Math.abs(x*c-z*s)-STALL.across/2, v = Math.abs(x*s+z*c)-STALL.deep/2;
      gap = Math.min(gap,Math.max(u,v));
    }
  }
  return gap;
}

test('a point in a painted stall moves to its end, faces the car and clears the next row',()=>{
  for (const angle of [0,.38,-1.23]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const lot = {t:'parking',o:rectangle(0,0,24,14).map(([x,z])=>[50+c*x-s*z,50+s*x+c*z])};
    const st = lotStalls(lot)[3];
    const x = st.x-.5*s, z = st.z+.5*c;
    const deco = new DecoSink(), cell = {paved:[lot]};
    const sink = model({x,z,cell,roll:.9,deco,terrain:{heightAt:(x,z)=>208+.07*z}});
    assert.ok(sink.mark());
    assert.ok(checkStalls(sink,[lot])>.05);
    assert.ok(deco.nrm[0]*s-deco.nrm[2]*c>.99);
    const base = points(sink).slice(0,36);
    assert.ok(Math.abs(Math.min(...base.map(v=>v[1]))-(208+.07*(st.z+3*c)-.1))<.001);
    assert.equal(model({x,z,cell:{...cell,buildings:[{o:rectangle(x-.2,z-.2,.4,.4)}]}}).mark(),0);
  }
});

test('a motorway lorry bay keeps its longer footprint and an explicit facing is respected',()=>{
  const lot = {t:'parking',o:rectangle(-49325,-9795,52,22)};
  const cell = {paved:[lot]};
  assert.equal(lotClass(lot.o),'lorry');
  const st = lotStalls(lot)[0];
  assert.equal(model({x:st.x,z:st.z,cell}).mark(),0);
  const deco = new DecoSink();
  const sink = model({x:st.x,z:st.z+3,cell,a:90,h:Math.PI/2,deco});
  assert.ok(sink.mark());
  assert.ok(points(sink).every(([,,z])=>z>st.z+4.3));
  assert.ok(deco.nrm[0]>.999);
});

test('Pardubice station from the Czech supplement through furnitureInto and a transferred worker cell',async t=>{
  const root = 'data/regions/cz/';
  t.mock.method(globalThis,'fetch',async url=>{
    const file = await readFile(new URL('../public/'+url,import.meta.url));
    if (url!==root+'manifest.json') return new Response(file);
    const manifest = JSON.parse(file);
    manifest.tiles = manifest.tiles.filter(t=>t.tx===0 && t.tz===-1);
    return Response.json(manifest);
  });
  const city = await loadCity(root+'manifest.json');
  await city.mapPropsReady;
  await city.ensureTiles(2300,-2400);
  assert.equal(mapDraw.charger,draw);
  const terrain = new Terrain();
  terrain.grids.set('0,-1',new Int16Array(await fetchGrid(city.gridDir,'terrain',0,-1,terrain.n)));
  const key = '0,-1', cell = city.chunkIndex.get(key);
  const emit = (c,ground) => {
    const f = c.furniture.find(o=>o.k==='charger' && o.source==='n12571345768');
    assert.deepEqual(f.p[0],[109.4,-68.6]);
    const sink = new TriSink();
    furnitureInto(sink,{...c,furniture:[f]},key,standingOn(c,key,ground),col,rndAt,chunkKey);
    assert.ok(sink.mark()>0);
    assert.deepEqual(sink.fixed,[0,sink.mark()]);
    return sink;
  };
  const original = emit(cell,terrain);
  const space = checkStalls(original,cell.paved.filter(lot=>lot.t==='parking'));
  assert.ok(Number.isFinite(space) && space>.05);
  const got = chunkSpec({city,terrain,mats:{terrain}},0,-1,'full',{terrain:new Map(),canopy:new Map()});
  const posted = structuredClone(got.spec,{transfer:got.transfer});
  // Compare full chunk payloads. Geometry must join existing street batches.
  const counts = include => {
    const spec = structuredClone(posted), c = spec.cells[key];
    if (!include) c.furniture = c.furniture.filter(f=>f.source!=='n12571345768');
    const {reply} = handleMessage(makeWorkerState(),{t:'build',spec,id:1});
    assert.equal(reply.t,'done',reply.error);
    const nodes = reply.payload.meta.nodes;
    const vertices = mat => nodes.reduce((n,o)=>n+(o.mat===mat ? o.geo.attrs.position.n : 0),0);
    return {nodes:nodes.length,street:vertices('flat'),lens:vertices('streetDeco')};
  };
  const before = counts(false), after = counts(true);
  assert.equal(after.nodes,before.nodes);
  assert.equal(after.street-before.street,original.pos.length/3);
  assert.equal(after.lens-before.lens,6);
  const worker = applySpec(posted,makeWorkerState().cache);
  const transferred = emit(worker.city.chunkIndex.get(key),worker.mats.terrain);
  assert.deepEqual(transferred.col,original.col);
  assert.ok(original.pos.every((v,i)=>Math.abs(v-transferred.pos[i])<.003));
});
