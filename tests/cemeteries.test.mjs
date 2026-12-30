import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadCity,pointInPolygon,polygonArea,chunkKey } from '../js/geo.js';
import { Terrain } from '../js/terrain.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { burialAreas } from '../scripts/lib/osm-features.mjs';
import { layout,planSquare,SIDE } from '../js/cemetery/plan.js';
import { markBurialGates } from '../js/cemetery/gates.js';
import { restoreCemeteries,outlineKey } from '../js/cemetery/catalog.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Cemeteries }=await import('../js/cemetery/view.js');
const { monument }=await import('../js/cemetery/models.js');
const root='data/regions/cz/';
const file=path=>readFileSync(new URL('../public/'+path,import.meta.url));
const box=(x,z,u,v)=>[[x,z],[u,z],[u,v],[x,v]];
const plot=(o,i)=>({t:'cemetery',o,i});
function all(world,f) {
  const b=layout(f), rows=[];
  for(let x=Math.floor(b.x0/SIDE)*SIDE;x<b.x1;x+=SIDE)
    for(let z=Math.floor(b.z0/SIDE)*SIDE;z<b.z1;z+=SIDE)
      for(const g of planSquare(world,x,z,[f])) {
        if(g.form===9)continue;
        assert.ok(g.x>=x && g.x<x+SIDE && g.z>=z && g.z<z+SIDE);
        rows.push(g);
      }
  return rows;
}
function sample(f,more={}) {
  const cell={green:[f],...more},chunkIndex=new Map();
  for(let i=-1;i<2;i++) for(let j=-1;j<2;j++) chunkIndex.set(i+','+j,cell);
  return {city:{chunkIndex},terrain:{heightAt:(x,z)=>200+x*.04-z*.03}};
}

test('small churchyards, reversed split relation and missing member',()=>{
  const geo=o=>o.map(([x,z])=>({lon:15.7560881+x/71648.6,lat:50.0317084-z/111230.7}));
  const way={id:1,type:'way',tags:{amenity:'grave_yard'},geometry:geo([...box(0,0,4,4),[0,0]])};
  const ring=box(0,0,25,25),members=[
    {type:'way',role:'outer',geometry:geo(ring.slice(0,3))},
    {type:'way',role:'outer',geometry:geo([ring[0],ring[3],ring[2]])},
    {type:'way',role:'inner',geometry:geo([...box(6,6,9,9),[6,6]])}];
  const rel={type:'relation',id:1,tags:{landuse:'cemetery'},members};
  const [tiny,compound]=burialAreas([way,rel,{...way,id:2,tags:{building:'church'}}]);
  assert.equal(polygonArea(tiny.o),16);
  assert.ok(all(sample(tiny),tiny).length);
  assert.equal(compound.i.length,1);
  assert.deepEqual(burialAreas([{...rel,members:members.slice(0,1)}]),[]);
  assert.deepEqual(burialAreas([{...way,type:'node'},{...way,tags:{building:'church'}}]),[]);
});

test('one owner across negative seams, courtyard holes and complete footprint clearance',()=>{
  const f=plot(box(-46,-27,46,27),[box(-35,-15,-24,7)]);
  const world=sample(f,{roads:[{p:[[2,-40],[2,40]],w:2}],water:[{o:box(8,9,15,20)}],
    buildings:[{o:box(-12,-19,-7,19)}],furniture:[{p:[[23,0]],k:'memorial'},{p:[[13,-7]],k:'gate'}],
    trees:[{p:[[28,3]]}],barriers:[{p:[[32,-30],[32,30]]}]});
  const rows=all(world,f);
  assert.ok(rows.length>150);
  assert.equal(new Set(rows.map(g=>g.x+','+g.z)).size,rows.length);
  assert.deepEqual(all(world,f),rows);
  for(const g of rows) {
    for(const u of [-g.w,0,g.w]) for(const v of [-g.d,0,g.d]) {
      const x=g.x+g.c*u-g.s*v,z=g.z+g.s*u+g.c*v;
      assert.ok(pointInPolygon(x,z,f.o) && !pointInPolygon(x,z,f.i[0]));
      assert.ok(Math.abs(x-2)>1.3 && Math.abs(x-32)>.4);
      assert.ok(!pointInPolygon(x,z,box(-12,-19,-7,19)) && !pointInPolygon(x,z,box(8,9,15,20)));
      assert.ok(Math.hypot(x-23,z)>1.95 && Math.hypot(x-13,z+7)>3.7 && Math.hypot(x-28,z-3)>.81);
      assert.ok(g.y>world.terrain.heightAt(x,z));
    }
  }
  const steep=sample(f);
  steep.terrain.heightAt=(x,z)=>z;
  assert.equal(all(steep,f).length,0);
});

test('hillside urn beds respect the real path inside a large industrial estate',()=>{
  const f=plot(box(2,2,43,43));
  const world=sample(f,{paved:[{o:box(-50,-50,60,60),t:'yard'},{o:box(12,2,18,43),t:'plaza'}]});
  world.terrain.heightAt=(x,z)=>200+.29*z;
  const graves=all(world,f);
  assert.ok(graves.length>50);
  assert.ok(graves.every(g=>g.form===5 && (g.x<11.5 || g.x>18.5)));
});

test('nested plots exclude the correct part of their parent and share no graves',()=>{
  const a=plot(box(-18,-16,48,45)),b=plot(box(2,2,35,35),[box(10,10,26,26)]);
  const world=sample(a,{green:[a,b]});
  const outer=all(world,a),inner=all(world,b);
  assert.ok(inner.length>0);
  assert.ok(outer.some(g=>pointInPolygon(g.x,g.z,b.i[0])));
  assert.ok(outer.every(g=>!pointInPolygon(g.x,g.z,b.o) || pointInPolygon(g.x,g.z,b.i[0])));
});

test('relation overrides a duplicate way, a gate opens only its wall',()=>{
  const a=plot(box(2,2,38,38)), b=plot(a.o,[box(4,4,8,8)]);
  const data={green:[a,b]};
  restoreCemeteries(data,[[outlineKey(a),'j'],['','',a.o]]);
  assert.ok(!data.burials && b._burialDuplicate && a.i.length===1);
  const gates=[{k:'gate',p:[[12,2]]},{k:'gate',p:[[12,50]]}];
  const wall={k:'wall',p:[[2,2],[12,2],[38,2]]};
  markBurialGates(new Map([['0,0',{barriers:[wall]}]]),[a],gates);
  assert.equal(Object.keys(wall._burialCuts).length,2);
  assert.ok(gates[0]._openMetalGate && !gates[1]._openMetalGate);
  assert.ok(all(sample(a),a).every(g=>g.form===6 && !g.lit));
});

test('a hedge tracing the whole cemetery leaves its interior free, a separate shrub bed stays clear',()=>{
  const f=plot(box(2,2,38,38)), hedge={t:'bush',o:f.o.slice().reverse()};
  const bed={t:'bush',o:box(8,9,16,19)};
  const world=sample(f,{green:[f,bed,hedge]});
  markBurialGates(world.city.chunkIndex,[f,bed,hedge],[]);
  assert.ok(hedge._burialHedge && !bed._burialHedge);
  const rows=all(world,f);
  assert.ok(rows.length>70 && rows.every(g=>!pointInPolygon(g.x,g.z,bed.o)));
});

test('stone profiles remain finite with cheaper distant models, collision and eviction',()=>{
  for(let form=0;form<10;form++) {
    const near=monument(form,2,0),far=monument(form,0,2);
    for(const a of Object.values(near.attributes)) assert.ok(a.array.every(Number.isFinite));
    assert.ok(near.index.count>far.index.count);
  }
  const f=plot(box(1,1,86,86)),world=sample(f);
  world.built=new Map([['0,0',{}]]);
  const view=new Cemeteries(),eye={x:24,z:24};
  for(let i=0;i<60;i++) view.update(world,eye,{});
  const rows=Array.from(view.blocks.values()).flatMap(b=>b.rows);
  assert.ok(rows.length>350 && view.meshes.length<60 && view.pending.length===0);
  assert.ok(rows.filter(g=>g.lit).length<rows.length*.3);
  const {x,z,y}=rows[0],p={x,z};
  assert.ok(!view.collide(p,.22,y+3));
  assert.ok(view.collide(p,.22,y));
  assert.ok(Math.hypot(p.x-x,p.z-z)>.42);
  Object.assign(world.terrain,{tile:4800,grids:new Map(),_gridVer:new Map()});
  view.update(world,{x:28,z:24},{});
  world.terrain.heightAt=()=>222;
  world.terrain._gridVer.set('0,0',1);
  for(let i=0;i<60;i++) view.update(world,eye,{});
  assert.ok(view.meshes.length && Array.from(view.blocks.values()).flatMap(b=>b.rows).every(g=>g.y===222.035));
  world.built.clear();
  view.update(world,eye,{});
  assert.equal(view.meshes.length,0);
  assert.equal(view.blocks.size,0);
});

test('live tile indexing, mapped outlines, terrain and mapped objects',async()=>{
  const manifest=JSON.parse(file(root+'manifest.json')), prev=globalThis.fetch;
  try {
    for(const [key,sites] of [
      ['0_0',[[1411.8,1235],[2514.1,744.4],[1755.6,1221.3],[1459.5,1459.4]]],
      ['-1_0',[[-1670.4,3484.2]]],['-1_1',[[-4458.7,5532.1],[-3002.2,7221.6]]],
      ['-20_-2',[[-91955.8,-5375.3],[-92885.9,-5593.6],[-95919.7,-6383.4]]],
      ['-11_-13',[[-49227.8,-60336.3]]],['41_7',[[201114.8,34242.6]]],
      ['-51_0',[[-240512.7,631.6]]],['17_5',[[81876,27984.2]]],
    ]) {
      globalThis.fetch=async path=>new Response(path===root+'manifest.json'
        ? JSON.stringify({...manifest,tiles:manifest.tiles.filter(t=>t.tx+'_'+t.tz===key)}) : file(path));
      const city=await loadCity(root+'manifest.json');
      await city.ensureTiles(...sites[0]);
      const terrain=new Terrain();
      terrain.grids.set(key.replace('_',','),heightsFromBytes(gunzipSync(file(root+'terrain/'+key+'.atg')),terrain.n));
      for(const xy of sites) {
        const f=city.green.find(f=>f.t==='cemetery' && f.o[0].join()===xy.join());
        assert.ok(f,xy.join());
        const rows=all({city,terrain},f);
        console.log(xy,rows.length,'lit',rows.filter(g=>g.lit).length,'holes',f.i?.length??0,'rite',f.rite);
        assert.ok(rows.length>0,xy.join());
        if(f.rite==='j') assert.ok(rows.every(g=>g.form===6 && !g.lit));
        if(f.rite==='w') assert.ok(rows.every(g=>g.form===7 && !g.lit));
        if(f.rite==='pet') assert.ok(rows.every(g=>g.form===5));
        assert.equal(new Set(rows.map(g=>g.x+','+g.z)).size,rows.length);
        for(const g of rows) {
          const cell=city.chunkIndex.get(chunkKey(g.x,g.z));
          assert.ok(!cell.buildings.some(w=>pointInPolygon(g.x,g.z,w.o) && !w.i?.some(h=>pointInPolygon(g.x,g.z,h))));
          assert.ok(!f.i?.some(h=>pointInPolygon(g.x,g.z,h)));
        }
      }
    }
  } finally {globalThis.fetch=prev;}
});
