import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { stock } from '../js/map-props/vending/stock.js';
import { readMapProps } from '../js/map-props/catalog.js';
import { mapDraw } from '../js/map-props/registry.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Color, Vector3 } = await import('three');
const { draw } = await import('../js/map-props/vending.js');
const { DecoSink } = await import('../js/propkit.js');
const { chunkKey, loadCity, setStreetCity } = await import('../js/geo.js');
const { propFacing } = await import('../js/furniture.js');
const { Terrain } = await import('../js/terrain.js');
const { heightsFromBytes } = await import('../js/mapgrid.js');
const { buildChunkMeshes, makeMaterials, standingOn } = await import('../js/meshes.js');
const { site } = await import('../js/map-props/vending/site.js');
const { handleMessage, makeWorkerState } = await import('../js/meshworker.js');
const { chunkSpec } = await import('../js/chunkspec.js');
const { decode } = await import('../js/geomcodec.js');
const { packVertices } = await import('../js/webgpu/geometry.js');

const root = 'data/regions/cz/';
const file = name => readFileSync(new URL('../public/'+name,import.meta.url));
const survey = JSON.parse(file(root+'map-props.json'));

test('real Czech supplement preserves each kind of machine across tiles', () => {
  const kinds = new Set(), tiles = new Set(), sources = new Set();
  for (const key of Object.keys(survey.tiles)) {
    for (const f of readMapProps(survey,...key.split('_').map(Number),0)) {
      if (f.k !== 'vending') continue;
      assert.ok(!sources.has(f.source));
      sources.add(f.source);
      tiles.add(key);
      kinds.add(stock(f.meta?.vending));
    }
  }
  assert.ok(tiles.size > 200 && sources.size > 3000);
  for (const kind of ['drinks','mixed','snacks','hot','refill','parking','tickets','bags','other'])
    assert.ok(kinds.has(kind),kind);
});

test('only explicit drink tags put bottles on shelves', () => {
  assert.equal(stock(' sweets; DRINKS '),'mixed');
  assert.equal(stock('drinks;food'),'mixed');
  assert.equal(stock('cold_drinks'),'drinks');
  assert.equal(stock('coffee'),'hot');
  assert.equal(stock('milk'),'refill');
  assert.equal(stock('excrement_bags'),'bags');
  assert.equal(stock('parking_tickets'),'parking');
  assert.equal(stock('public_transport_tickets'),'tickets');
  for (const value of ['fuel','bottle_return','coin_change_machine','flowers','',undefined])
    assert.ok(!['drinks','mixed','hot','refill'].includes(stock(value)));
});

// Inspect the triangles before float32 storage. The integration test below
// also exercises the private TriSink in meshes.js and the worker codec.
function sample(vending,{h=0,cell,terrain,glass=true,meta,seed=.39}={}) {
  const xyz=[], rgb=[], deco=glass ? new DecoSink() : null;
  const sink={
    tri(ax,ay,az,bx,by,bz,cx,cy,cz,r,g,b) {
      xyz.push(ax,ay,az,bx,by,bz,cx,cy,cz);
      rgb.push(r,g,b);
    },
    quad(ax,ay,az,bx,by,bz,cx,cy,cz,dx,dy,dz,r,g,b) {
      this.tri(ax,ay,az,bx,by,bz,cx,cy,cz,r,g,b);
      this.tri(ax,ay,az,cx,cy,cz,dx,dy,dz,r,g,b);
    },
  };
  const f = { k:'vending', p:[[0,0]], meta:vending ? {vending,...meta} : meta };
  draw(sink,0,221,0,h,hex=>new Color(hex).toArray(),deco,i=>(seed+i*.37)%1,false,f,cell,terrain);
  return {xyz,rgb,deco};
}

test('absolute heights, winding, recessed shelves, deterministic variations and shared panes', () => {
  const h=1.16, c=Math.cos(h), s=Math.sin(h);
  assert.equal(draw.length,12);
  for (const tag of ['drinks','food','drinks;food','coffee','milk','parking_tickets',
    'public_transport_tickets','excrement_bags','fuel',undefined]) {
    const m=sample(tag,{h});
    const {xyz,rgb,deco}=m;
    assert.deepEqual(m,sample(tag,{h}));
    assert.deepEqual(xyz,sample(tag,{h,glass:false}).xyz);
    assert.notDeepEqual(rgb,sample(tag,{h,seed:.92}).rgb);
    assert.ok(xyz.length > 9*40 && xyz.length < 9*750);
    assert.ok(rgb.every(n=>n>=0 && n<.89));
    for(let i=0;i<xyz.length;i+=9) {
      const a=new Vector3().fromArray(xyz,i);
      const b=new Vector3().fromArray(xyz,i+3);
      const d=new Vector3().fromArray(xyz,i+6);
      for (const p of [a,b,d]) {
        assert.ok(Math.abs(c*p.x-s*p.z)<.5);
        assert.ok(Math.abs(s*p.x+c*p.z)<.46);
        assert.ok(p.y>=220.98 && p.y<223);
      }
      assert.ok(b.sub(a).cross(d.sub(a)).lengthSq()>1e-10);
    }
    if (tag==='excrement_bags') assert.equal(deco.pos.length,0);
    else {
      assert.equal(deco.pos.length,18);
      assert.ok(deco.nrm[0]*s+deco.nrm[2]*c>.99999);
      assert.ok(deco.pos[0]*s+deco.pos[2]*c>.19);
    }
  }
  const {xyz,deco} = sample('drinks');
  const window=deco.pos[2];
  const inside = xyz.filter((z,i)=>i%3===2 && xyz[i-2]>-.41 && xyz[i-2]<.19 &&
    xyz[i-1]>221.61 && xyz[i-1]<222.58);
  assert.ok(inside.length>500 && Math.max(...inside)<window);
});

test('skip indoor, unsafe or obstructed anchors and seat a level plinth on slopes', () => {
  for (const meta of [{indoor:'yes'},{location:'underground'}])
    assert.equal(sample('coffee',{meta}).xyz.length,0);
  const o=[[-3,-3],[3,-3],[3,3],[-3,3]];
  const p=[[-4,0],[4,0]];
  for (const cell of [{buildings:[{o}]},{water:[{o}]},{roads:[{p,d:1,w:6}]},
    {rails:[{p}]},{furniture:[{p:[[0,0]],k:'shelter'}]}])
    assert.equal(sample('drinks',{cell}).xyz.length,0);
  const terrain={heightAt:x=>221+x*.11};
  const ys=sample('coffee',{terrain}).xyz.filter((_,i)=>i%3===1);
  assert.ok(Math.min(...ys)<220.95 && Math.max(...ys)>222.86);
  assert.equal(sample('coffee',{terrain:{heightAt:x=>221+x}}).xyz.length,0);
});

test('respect bearings, leave a walking lane, do not cross a fence on a setback',()=>{
  const p=[[-5,.54],[5,.54]];
  const cell={roads:[{p,t:'footway',w:1.8}]};
  const f={k:'vending',a:0,p:[[0,0]]};
  const placed=site(0,221,0,0,.97,.9,f,cell);
  assert.ok(placed && placed.z+.45<=.54-.9);
  assert.equal(placed.h,0);
  cell.barriers=[{p:[[-5,-.4],[5,-.4]]}];
  assert.equal(site(0,221,0,0,.97,.9,f,cell),undefined);
  const wall={buildings:[{o:[[-4,-3],[4,-3],[4,-.54],[-4,-.54]]}]};
  const faced=site(0,221,0,Math.PI,.97,.9,{},wall);
  assert.equal(faced.h,0);
  assert.equal(site(0,221,0,.05,.97,.9,{...f,a:2.86},wall).h,.05);
});

test('real Pardubice placement and chunk geometry',async t=>{
  const manifest=JSON.parse(file(root+'manifest.json'));
  manifest.tiles=manifest.tiles.filter(tile=>tile.tx===0 && tile.tz===-1);
  const prev=globalThis.fetch;
  t.after(()=>{globalThis.fetch=prev; setStreetCity(null);});
  globalThis.fetch=async p=>new Response(p===root+'manifest.json' ? JSON.stringify(manifest) : file(p));
  const city=await loadCity(root+'manifest.json');
  await city.mapPropsReady;
  await city.ensureTiles(1053,-1113);
  setStreetCity(city);
  assert.equal(mapDraw.vending,draw);
  const terrain=new Terrain(),mats=makeMaterials();
  terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(file(root+'terrain/0_-1.atg')),terrain.n));
  mats.terrain=terrain;
  await t.test('compact snack and coffee pair at Kunětická stays clear and order-independent',()=>{
    const key=chunkKey(1568.7,-1639.9),cell=city.chunkIndex.get(key);
    const stand=standingOn(cell,key,terrain);
    const pair=cell.furniture.filter(f=>['n8911838696','n8911838697'].includes(f.source));
    assert.deepEqual(pair.map(f=>stock(f.meta.vending)).sort(),['hot','snacks']);
    const [a,b]=pair.map(f=>{
      const [[x,z]]=f.p;
      const args=[x,stand.heightAt(x,z),z,propFacing(cell,f),.97,.9,f];
      const p=site(...args,cell,stand);
      assert.deepEqual(p,site(...args,{...cell,furniture:[...cell.furniture].reverse()},stand));
      assert.ok(p.scale>=.75 && p.scale<1);
      return p;
    });
    assert.equal(a.h,b.h);
    const gap=Math.abs((b.x-a.x)*Math.cos(a.h)-(b.z-a.z)*Math.sin(a.h))-.97*a.scale;
    assert.ok(Math.abs(gap-.05)<.001);
  });
  await t.test('riverfront drink machine survives real terrain, TriSink and meshworker',()=>{
    const key=chunkKey(1052.8,-1112.6),cell=city.chunkIndex.get(key);
    const f=cell.furniture.find(p=>p.source==='n12882821102');
    assert.equal(f.meta.vending,'drinks');
    const [[x,z]]=f.p, h=propFacing(cell,f);
    const [cx,cz]=key.split(',').map(Number);
    const {spec}=chunkSpec({city,terrain,mats},cx,cz,'full');
    const main=buildChunkMeshes(city,cx,cz,mats,'full');
    const {reply}=handleMessage(makeWorkerState(),{t:'build',id:1,spec:structuredClone(spec)});
    assert.equal(reply.t,'done',reply.error);
    const worker=decode(reply.payload,mats);
    for (const group of [main,worker]) {
      group.updateMatrixWorld(true);
      const pane=group.children.find(m=>m.material===mats.streetDeco);
      const flat=group.children.find(m=>m.material===mats.flat && m.castShadow);
      const pts=[];
      for(const mesh of [pane,flat]) {
        const a=mesh.geometry.attributes;
        const data=packVertices(a);
        let n=0;
        const p=new Vector3();
        for(let i=0;i<data.length;i+=12) {
          p.fromArray(data,i).applyMatrix4(mesh.matrixWorld);
          if (Math.hypot(p.x-x,p.z-z)>.75 || p.y<216.8 || p.y>218.6) continue;
          if (mesh===pane) pts.push(p.clone());
          n++;
        }
        if(mesh===flat) assert.ok(n>1200);
      }
      assert.equal(pts.length,6);
      assert.ok(Math.abs(pts[0].distanceTo(pts[1])-.62)<.007);
      assert.ok(Math.abs(pts[1].distanceTo(pts[2])-1.045)<.007);
      const front=new Vector3(Math.sin(h),0,Math.cos(h));
      assert.ok(pts[1].sub(pts[0]).cross(pts[2].sub(pts[0])).normalize().dot(front)>.99);
    }
  });
});
