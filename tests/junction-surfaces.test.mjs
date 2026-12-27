import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { GroundClass, decodeRLE } from '../js/groundclass.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { GroundContact } from '../js/ground-contact.js';
import { sealedGrid } from '../js/sealed.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Terrain }=await import('../js/terrain.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { GrassMask }=await import('../js/grassmask.js');
const { loadCity, indexJunctions, roadGradeY }=await import('../js/geo.js');
const { makeMaterials, buildChunkMeshes }=await import('../js/meshes.js');
const { SURF }=await import('../js/surfaces.js');

test('a lone asphalt pixel in a forecourt differs from a strip continuing across a chunk',()=>{
  const ground=new GroundClass(), g=new Uint8Array(1200*1200);
  ground.grids.set('0,0',g);
  const k=1200*10+29;
  g[k]=2;
  for (const d of [-1200,-1199,1]) g[k+d]=1;
  assert.equal(ground.classAt(118,42),1);
  assert.equal(ground.rectsIn(0,0).some(r=>r.c===2),false);
  g[k+1]=2;
  for (const x of [118,122]) {
    assert.equal(ground.classAt(x,42),2);
    assert.ok(ground.rectsIn(x<120?0:120,0).some(r=>r.c===2));
  }
  g.fill(0);
  g[k]=2;
  assert.equal(ground.classAt(118,42),2);
});

const drive=(id,p,extra={})=>({_id:id,p,t:'service',d:1,w:4.8,s:'asphalt',...extra});

test('three drives alone do not tile the green space, a mapped walk can still join the network',()=>{
  const roads=[drive(1,[[20,35],[100,35]]),drive(2,[[20,49],[100,49]]),drive(3,[[60,15],[60,80]])];
  const check=()=>sealedGrid({roads},0,0)?.[21*60+32]??0;
  assert.equal(check(),0);
  roads.push({t:'footway',w:2,s:'paving',p:[[68,23],[68,65]]});
  assert.equal(check(),1);
});

test('a short forecourt join stops at a mapped lawn and never crosses another lane',()=>{
  const r=drive(1,[[20,50],[100,50]]);
  const slabs=[{x0:32,x1:84,z0:56,z1:64,c:1}];
  const green=[{t:'grass',o:[[38,52],[46,52],[46,56],[38,56]]}];
  const grid=sealedGrid({roads:[r],green},0,0,null,null,null,slabs);
  assert.equal(grid[27*60+32],1);
  assert.equal(grid[27*60+21],0);
  assert.equal(grid[23*60+32],0);
  assert.equal(grid[27*60+10],0);
  r.br=1;
  assert.equal(sealedGrid({roads:[r]},0,0,null,null,null,slabs),null);
});

test('a circular service drive with a tangent road and a single entry stays open',()=>{
  const points=Array.from({length:24},(_,i)=>[80+5*Math.cos(i*Math.PI/12),50+5*Math.sin(i*Math.PI/12)]);
  const ring=drive(1,[...points,points[0]]);
  indexJunctions([ring,drive(2,[[85,50],[105,50]]),drive(3,[[80,44],[105,44]])]);
  assert.equal(ring._isl,undefined);
});

test('an untagged compact circle needs ground-level approaches and keeps its traffic rules',()=>{
  for (const changes of [{},{l:1},{tun:true},{br:1},{s:'gravel'},{t:'residential'}]) {
    const points=Array.from({length:24},(_,i)=>[40+5*Math.cos(i*Math.PI/12),50+5*Math.sin(i*Math.PI/12)]);
    const ring=drive(1,[...points,points[0]],changes);
    const a=drive(2,[[45,50],[66,50]]), b=drive(3,[[40,29],[40,44.7]]);
    indexJunctions([ring,a,b]);
    assert.equal(!!ring._isl,!Object.keys(changes).length);
    assert.equal(ring.rb,undefined);
    assert.equal(ring.ow,undefined);
    if (!ring._isl) continue;
    assert.equal(ring._j0,undefined);
    assert.equal(a._j0,undefined);
    const terrain={heightAt:(x,z)=>200+.02*x+.01*z,ready:()=>true};
    const y=roadGradeY(ring,12,terrain);
    assert.equal(roadGradeY(a,0,terrain),y);
    assert.equal(roadGradeY(b,b._len,terrain),y);
  }
});

test('Pardubice service court joins six approaches across three mesh owners',async t=>{
  const root='data/regions/cz/', file=root+'manifest.json';
  const read=name=>readFileSync(new URL('../public/'+name,import.meta.url));
  const manifest=JSON.parse(read(file));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===-1 && row.tz===-1);
  t.mock.method(globalThis,'fetch',async name=>new Response(name===file ? JSON.stringify(manifest) : read(name)));
  const city=await loadCity(file);
  await city.ensureTiles(-355,-292);
  const terrain=new Terrain(), ground=new GroundClass();
  for (let x=-2;x<=0;x++) for (let z=-2;z<=0;z++) terrain.grids.set(x+','+z,
    heightsFromBytes(gunzipSync(read(root+'terrain/'+x+'_'+z+'.atg')),241));
  conformTerrainTile(terrain,city,-1,-1);
  const data=read('data/ground/-1_-1.bin');
  ground.grids.set('-1,-1',decodeRLE(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),1200*1200));
  const mats=Object.assign(makeMaterials(),{terrain,ground,trees:false,facades:false,lamps:false,hidden:{has:()=>true}});
  const built=new Map();
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground,built,mats});
  const mask=new GrassMask(city,ground,terrain,built);
  mask.ultra=true;
  const ways=new Set();
  for (const i of [-4,-3,-2]) {
    const key=i+',-3';
    built.set(key,buildChunkMeshes(city,i,-3,mats,'full'));
    for (const r of city.chunkIndex.get(key).roads) ways.add(r);
  }
  for (const key of ['-3,-3','-4,-3']) mask._build(key);
  const ring=[...ways].find(r=>r._serviceLoop && Math.hypot(r._isl[0]+361,r._isl[1]+282)<1);
  const [cx,cz]=ring._isl;
  const mouths=[...ways].filter(r=>r._loopMouth && [r.p[0],r.p.at(-1)].some(([x,z])=>Math.hypot(x-cx,z-cz)<9));
  assert.equal(mouths.length,6);
  for (const r of mouths) {
    const s=Math.hypot(r.p[0][0]-cx,r.p[0][1]-cz)<9 ? 0 : r._len;
    assert.equal(roadGradeY(r,s,terrain),roadGradeY(ring,0,terrain));
  }
  const reader=new GroundContact(true);
  let count=0, worst=0;
  function check(x,z,materials,contact=false) {
    const p={}, y=world.heightAt(x,z);
    reader.prepare(world,x,z,0);
    reader.read(p,world,{y},x,z);
    assert.ok(p.surveyed && materials.includes(p.id),'material '+p.id+' at '+[x,z]);
    if (contact) {
      worst=Math.max(worst,Math.abs(y-p.y),Math.abs(world.surfaceY(x,z).y-p.y));
      assert.ok(worst<.012,'contact '+worst+' at '+[x,z]);
    }
    count++;
  }
  for (let a=0;a<360;a++) {
    const x=Math.cos(a*Math.PI/180),z=Math.sin(a*Math.PI/180);
    for (const r of [0,1.8,2.38,2.55,2.9,3.35,4,5.3,6.6,7.2]) {
      check(cx+r*x,cz+r*z,[r<2.2 ? SURF.cobble : r<2.5 ? SURF.concrete : SURF.asphalt],true);
      assert.equal(mask.heightAt(cx+r*x,cz+r*z),0);
    }
  }
  // An isolated 4 m asphalt prediction and an open triangular corner
  // used to bite into this slab at the end of the long diagonal approach.
  for (let z=-292;z<=-286.5;z+=.1) for (let x=-351.8;x<=-345.1;x+=.1) {
    check(x,z,[SURF.paving]);
    assert.equal(mask.heightAt(x,z),0,'grass at '+[x,z]);
  }
  for (let z=-306;z<=-287.25;z+=.15) {
    const edge=-358.5-(z+286.8)*40.5/62.2+2.4*Math.hypot(1,40.5/62.2);
    check(edge-.15,z,[SURF.asphalt]);
    for (const d of [.05,.25,.5,.75]) check(edge+d,z,[SURF.concrete,SURF.paving]);
  }
  // A walk beside the left shoulder must not project its tiles through
  // the carriageway, even where an oblique road crosses a grid diagonal.
  for (let z=-306;z<=-291;z+=.1) {
    const other=-358.5-(z+286.8)*40.5/62.2-2.4*Math.hypot(1,40.5/62.2);
    for (const d of [.1,.2,.3,.45,.65,.9]) check(other-d,z,[SURF.concrete,SURF.grass]);
  }
  // Between the two drives on the right, one continuous lawn with a
  // kerb at each end. The closing used to throw paving into this wedge.
  for (let z=-296;z<=-289.8;z+=.1) {
    for (let x=-361.25;x<=-360.2;x+=.1) check(x,z,[SURF.grass]);
  }
  assert.ok(mask.heightAt(-361,-293)>0);
  for (let z=-289.2;z<=-287;z+=.1) for (let x=-365.4;x<=-358;x+=.1)
    check(x,z,[SURF.asphalt],true);
  t.diagnostic(count+' surface samples, maximum measured contact error '+(worst*1000).toFixed(2)+' mm');
});
