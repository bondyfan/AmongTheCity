import test from 'node:test';
import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { draw } from '../js/map-props/cabinet.js';
import { mapDraw } from '../js/map-props/registry.js';

register(new URL('./three-alias.mjs',import.meta.url));
// Expose the private production sink and seed only to this test process.
const hooks=registerHooks({
  load(url,ctx,next) {
    const r=next(url,ctx);
    return url.endsWith('/js/meshes.js')
      ? {...r,source:Buffer.from(r.source)+'\nexport { TriSink, rnd };'} : r;
  },
});
const {TriSink,standingOn,makeMaterials,rnd}=await import('../js/meshes.js');
hooks.deregister();
const {Color}=await import('three');
const {furnitureInto,propFacing}=await import('../js/furniture.js');
const {loadCity,chunkKey}=await import('../js/geo.js');
const {Terrain}=await import('../js/terrain.js');
const {chunkSpec,applySpec,withJunctions}=await import('../js/chunkspec.js');
const {makeWorkerState}=await import('../js/meshworker.js');

const rgb=hex=>new Color(hex).toArray();
const flat={heightAt:()=>221};
const randomAt=(x,z,i)=>rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
function model(meta, {h=0, x=0, z=0, cell={}, terrain=flat, choice=.93}={}) {
  const sink=new TriSink(), f={k:'cabinet',p:[[x,z]],meta};
  draw(sink,x,terrain.heightAt(x,z),z,h,rgb,null,i=>i ? .71 : choice,false,
    f,{...cell,furniture:[...(cell.furniture??[]),f]},terrain);
  return sink;
}
const axis=(sink,k)=>sink.pos.filter((_,i)=>i%3===k);
const top=sink=>Math.max(...axis(sink,1));
const range=(sink,k)=>Math.max(...axis(sink,k))-Math.min(...axis(sink,k));
const electrical={street_cabinet:'power'};

test('stable variations, absolute levels, metric tags and a limit on geometry per fixture',()=>{
  assert.equal(draw.length,12);
  const types=[undefined,electrical,{operator:'CETIN a.s.'},{street_cabinet:'gas'},
    {street_cabinet:'traffic_signals'},{street_cabinet:'postal_service'},{location:'pole'}];
  const heights=new Set();
  for (const meta of types) {
    const sink=model(meta);
    assert.deepEqual(sink,model(structuredClone(meta)));
    assert.ok(sink.pos.length/9>=90 && sink.pos.length/9<=230);
    assert.deepEqual(sink.fixed,[]);
    assert.equal(sink.sf.length,sink.pos.length/3);
    assert.ok(sink.col.every(v=>Number.isFinite(v) && v>=0 && v<=1));
    assert.ok(top(sink)>221.75 && top(sink)<223);
    heights.add(top(sink));
  }
  assert.ok(heights.size>=6);
  assert.ok(range(model(undefined,{choice:.11}),0)<range(model(undefined,{choice:.68}),0));
  const tagged=model({height:'1,45 m',width:'1.22',material:'plastic'});
  assert.equal(top(tagged),222.45);
  assert.equal(range(tagged,0),1.22);
  assert.equal(range(model({width:'999',height:'999'}),0),1.52);
  assert.deepEqual(model({width:'broken',height:'4;3'}).pos,model().pos);
});

test('winding survives the CZ world-coordinate Float32 grid and the warning faces the street',()=>{
  const yellow=rgb(0xf6c430);
  for (const [x,z] of [[333,-788],[-95688,-6500],[136882,89536]]) {
    for (const tag of [electrical,{...electrical,location:'pole'}]) {
      for (let k=0;k<32;k++) {
        const h=k*Math.PI/16+.005;
        const sink=model(tag,{x,z,h});
        const geo=sink.geo(), p=geo.attributes.position.array;
        let warning=0;
        for (let i=0;i<p.length;i+=9) {
          const dx=p[i+3]-p[i], dy=p[i+4]-p[i+1], dz=p[i+5]-p[i+2];
          const ex=p[i+6]-p[i], ey=p[i+7]-p[i+1], ez=p[i+8]-p[i+2];
          const [a,b,c]=sink.nrm.slice(i,i+3);
          const dot=a*(dy*ez-dz*ey)+b*(dz*ex-dx*ez)+c*(dx*ey-dy*ex);
          assert.ok(dot>0,`triangle ${i/9}, x=${x}, h=${h}`);
          if (!yellow.every((v,k)=>v===sink.col[i+k])) continue;
          assert.ok(a*Math.sin(h)+c*Math.cos(h)>.999);
          assert.ok((p[i]-x)*Math.sin(h)+(p[i+2]-z)*Math.cos(h)>.1);
          warning++;
        }
        assert.ok(warning>0);
        geo.dispose();
      }
    }
  }
});

test('doors stay upright across a slope, the buried socket reaches the low corner',()=>{
  const terrain={heightAt:(x,z)=>221+.21*x-.06*z};
  const cabinet=model(electrical,{terrain});
  assert.ok(Math.min(...axis(cabinet,1))<220.89);
  assert.ok(top(cabinet)>222.23);
  assert.equal(model(electrical,{terrain:{heightAt:x=>221+x}}).pos.length,0);
  assert.equal(model(electrical,{terrain:{heightAt:()=>NaN}}).pos.length,0);
});

test('adjacent unsized cabinets fit the row without touching or depending on draw order',()=>{
  const at=x=>({p:[[x,0]],k:'cabinet',meta:electrical});
  const a=model(electrical,{cell:{furniture:[at(.72)]}});
  const b=model(electrical,{x:.72,cell:{furniture:[at(0)]}});
  assert.ok(a.pos.length && b.pos.length);
  assert.ok(Math.max(...axis(a,0))+.06<Math.min(...axis(b,0)));
  assert.equal(model({...electrical,width:'1.2'},{cell:{furniture:[at(.72)]}}).pos.length,0);
});

test('street side, full footprint, pedestrians, stop bays and obstructions constrain placement',()=>{
  const road={t:'residential',w:6,d:1,p:[[-25,0],[25,0]]};
  const cell={roads:[road]};
  const right=model(electrical,{cell,z:3.1,h:Math.PI});
  const left=model(electrical,{cell,z:-3.1});
  assert.ok(right.pos.length && Math.min(...axis(right,2))>3.18);
  assert.ok(left.pos.length && Math.max(...axis(left,2))< -3.18);
  assert.equal(model(electrical,{cell}).pos.length,0);
  const bay={...road,_bays:[25,-1]};
  assert.equal(model(electrical,{z:4,h:Math.PI,cell:{roads:[bay]}}).pos.length,0);
  const foot={t:'footway',w:1.9,p:road.p};
  const edge=model(electrical,{z:.65,h:Math.PI,cell:{roads:[foot]}});
  assert.ok(edge.pos.length && Math.min(...axis(edge,2))>.93);
  const wall={o:[[-4,-4],[4,-4],[4,4],[-4,4]]};
  for (const cell of [{buildings:[wall]},{water:[wall]},{rails:[road]},
    {furniture:[{p:[[0,0]],k:'shelter'}]}, {crossings:[{p:[[0,0]]}]},
    {barriers:[{p:[[0,-5],[0,5]]}]}]) {
    assert.equal(model(electrical,{cell}).pos.length,0);
  }
  for (const meta of [{building:'industrial'},{indoor:'yes'},{location:'underground'}])
    assert.equal(model(meta).pos.length,0);
});

test('Pardubice station row reaches the shared furniture batch unchanged across the worker boundary',async t=>{
  const local=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const root='data/regions/cz/', path=root+'manifest.json';
  const manifest=JSON.parse(local(path));
  manifest.tiles=manifest.tiles.filter(r=>r.tx===-1 && r.tz===-1);
  t.mock.method(globalThis,'fetch',async url=>new Response(url===path ? JSON.stringify(manifest) : local(url)));
  const city=await loadCity(path);
  await city.mapPropsReady;
  await city.ensureTiles(-93,-162);
  assert.equal(mapDraw.cabinet,draw);
  const terrain=new Terrain(), key='-1,-2';
  terrain.grids.set('-1,-1',heightsFromBytes(gunzipSync(local(root+'terrain/-1_-1.atg')),terrain.n));
  const mats=makeMaterials();
  Object.assign(mats,{terrain,facades:false,trees:false,ground:null,canopy:null,hidden:new Set()});
  const {spec,transfer}=chunkSpec({city,terrain,mats},-1,-2,'full');
  const worker=applySpec(structuredClone(spec,{transfer}),makeWorkerState().cache);
  function row(city,terrain) {
    const cell=city.chunkIndex.get(key);
    const cabinets=cell.furniture.filter(f=>f.k==='cabinet' && Math.abs(f.p[0][0]+93)<2 &&
      Math.abs(f.p[0][1]+162.4)<.2);
    assert.equal(cabinets.length,3);
    const stand=standingOn(cell,key,terrain);
    const batch=new TriSink();
    furnitureInto(batch,cell,key,stand,rgb,randomAt,chunkKey);
    const out=[];
    for (const f of cabinets) {
      const [x,z]=f.p[0], y=stand.heightAt(x,z), h=propFacing(cell,f);
      assert.ok(Math.cos(h)>.95 && y>215 && y<225);
      const s=new TriSink();
      draw(s,x,y,z,h,rgb,null,i=>randomAt(x,z,i),cell.roads.some(r=>r._square),f,cell,stand);
      assert.ok(s.pos.length>0);
      const start=batch.pos.findIndex((v,j)=>v===s.pos[0] && s.pos.every((p,i)=>batch.pos[i+j]===p));
      assert.ok(start>=batch.fixed[0] && start+s.pos.length<=batch.fixed[1],f.source);
      out.push(s.pos);
    }
    return out;
  }
  const original=row(city,terrain);
  const copy=withJunctions(worker.junctions,worker.clusters,()=>row(worker.city,worker.mats.terrain));
  assert.deepEqual(copy,original);
});
