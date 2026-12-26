import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { CityWorld }=await import('../js/city.js');
const { K }=await import('../js/landmarkskit.js');
const { landmarkOf, landmarkSolids, solidHas, inLandmark, LandmarkBatch, landmarkExtras }=await import('../js/landmarks.js');
const { buildFar, FAR_SET }=await import('../js/landmarksfar.js');
const { VINOHRADY, MIRU_PARK }=await import('../js/vinohrady/index.js');
const { basilica, STEPS, stairY, foot, pavingHeight, capek }=await import('../js/vinohrady/plan.js');
const { eventAt, stalls }=await import('../js/vinohrady/market.js');
const { updateSquare, movable }=await import('../js/vinohrady/square.js');
const { Terrain,groundFor }=await import('../js/terrain.js');
const { CHUNK }=await import('../js/config.js');
const { chunkKey,distPointToSegment }=await import('../js/geo.js');
const read=file=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+file,import.meta.url)));
const terrain=new Terrain(),tiles=[];
for(const z of [-2,-1]) {
  terrain.grids.set('-20,'+z,heightsFromBytes(read('terrain/-20_'+z+'.atg'),terrain.n));
  tiles.push(decodeMap(read('tiles/-20_'+z+'.atc')));
}
const F=basilica(null);
const buildings=tiles.flatMap(t=>t.buildings.filter(f=>f.o.some(([x,z])=>Math.hypot(x+94500,z+4867)<160)));
const find=l=>buildings.filter(f=>landmarkOf(f)===l);
const near=[-94564,-4852];
const point=(u,v)=>{const [x,z]=F.xz(u,v);return {x,z};};

test('Praha 2 replaces four landmarks and exactly the two duplicate OSM tower footprints',()=>{
  for(const l of VINOHRADY) {
    const matches=find(l);
    assert.equal(matches.length,1,l.id);
    const [f]=matches;
    assert.equal(landmarkOf({...f,_lm:undefined,o:f.o.slice(3).concat(f.o.slice(0,3)).reverse()}),l);
    assert.notEqual(landmarkOf({...f,_lm:undefined,o:f.o.map(([x,z])=>[x-49,z])}),l);
    if(l.hide)assert.deepEqual(landmarkSolids(f),[]);
  }
  assert.ok(inLandmark([],...capek));
  assert.ok(!inLandmark([],-94621.7,-4893.3));
  assert.equal(landmarkOf(buildings.find(f=>f.u==='ticket'&&f.n==='Divadlo na Vinohradech'))?.id??null,null);
});

test('deterministic near models, original far silhouette and the two 60 m spires agree',t=>{
  for(const l of VINOHRADY.filter(l=>!l.hide)) {
    const [f]=find(l),base=groundFor(f,terrain);
    function make() {
      const b=new LandmarkBatch();
      const marks=new Map();
      b.add(l,f,base,terrain,[],{marks});
      assert.equal(marks.size,0,'local inscriptions must not depend on the shop texture atlas');
      return b.sink;
    }
    const a=make(),b=make();
    t.diagnostic(l.id+' '+a.tris+' tris, ground '+base);
    assert.ok(a.tris<18000 && a.tris>500);
    assert.deepEqual(a.pos,b.pos);
    assert.ok(a.pos.every(Number.isFinite) && a.nrm.every(Number.isFinite));
    if(l.kind!=='church') {
      const ys=[];
      for(let i=0;i<a.pos.length/3;i++)
        if(a.uv[2*i]===K.metal/16 && a.uv[2*i+1]===.18)ys.push(a.pos[3*i+1]-base);
      assert.ok(ys.length>75 && Math.min(...ys)>3 && Math.max(...ys)-Math.min(...ys)<1,
        'nameplate outside the fascia on '+l.id);
    }
    for(const data of [a.uv,a.uv1,a.col])assert.ok(data.every(v=>v>=0&&v<=1));
    if(l.kind!=='church')continue;
    const tips=new Set();
    for(let i=0;i<a.pos.length;i+=3)if(a.pos[i+1]>base+59.98)tips.add(Math.sign(F.local(a.pos[i],a.pos[i+2])[0]));
    assert.equal(tips.size,2);
    const far=FAR_SET.find(e=>e.id===l.id), g=buildFar(far);
    assert.ok(g.attributes.position.count/3<350);
    assert.ok(Math.abs(base-far.ground)<.55);
    g.dispose();
  }
});

test('stair and portal contact follows each tread, with no solid left across the landing',()=>{
  const walls=landmarkSolids(find(VINOHRADY[0])[0]);
  const start=terrain.heightAt(...foot)+pavingHeight;
  for(let i=0;i<STEPS.count;i++) {
    const p=F.xz(0,STEPS.nose-(i+.5)*STEPS.run);
    assert.equal(walls.some(s=>solidHas(s,...p)),false);
    assert.ok(Math.abs(stairY(terrain,...p,Infinity)-start-(i+1)*STEPS.rise)<1e-6);
  }
  assert.ok(!walls.some(s=>solidHas(s,...F.xz(0,1.8))));
  assert.ok(walls.some(s=>solidHas(s,...F.xz(0,1.15))));
  assert.ok(walls.some(s=>solidHas(s,...F.xz(0,-.55))));
  for(const u of [-8.6,8.6])assert.ok(walls.some(s=>s.top>=42&&solidHas(s,...F.xz(u,-4.75))));
});

test('park is split by ownership across actual cells and all new surfaces and huts clear both tracks',t=>{
  const tracks=tiles.flatMap(t=>t.rails.filter(r=>r.t==='tram'&&r.p.some(([x,z])=>Math.hypot(x-near[0],z-near[1])<105)));
  assert.ok(tracks.length>=2);
  const pts=movable.flatMap(o=>o.ring);
  let count=0,cells=0;
  for(let cx=-790;cx<=-786;cx++)for(let cz=-42;cz<=-40;cz++) {
    if(!landmarkExtras(cx,cz,CHUNK).includes(MIRU_PARK))continue;
    const b=new LandmarkBatch();
    b.extra(MIRU_PARK,{key:cx+','+cz,chunkOf:chunkKey,terrain});
    if(!b.sink.tris)continue;
    cells++;
    const p=b.sink.pos;
    count+=b.sink.tris;
    for(let i=0;i<p.length;i+=3)pts.push([p[i],p[i+2]]);
  }
  assert.ok(cells>=2 && count>1000&&count<13500);
  let clearance=Infinity;
  for(const r of tracks)for(let i=1;i<r.p.length;i++) {
    const a=r.p[i-1],b=r.p[i];
    for(const [x,z] of pts)clearance=Math.min(clearance,distPointToSegment(x,z,a[0],a[1],b[0],b[1]));
  }
  t.diagnostic('park '+count+' tris in '+cells+' chunks, rail clearance '+clearance.toFixed(2)+' m');
  assert.ok(clearance>3.1);
});

test('2026 Prague dates and manual season overrides',()=>{
  const at=s=>eventAt(Date.parse(s),{season:'auto'});
  assert.equal(at('2026-03-20T22:59Z'),null);
  assert.equal(at('2026-03-20T23:00Z'),'easter');
  assert.equal(at('2026-04-06T19:00Z'),'easter');
  assert.equal(at('2026-04-06T22:00Z'),null);
  assert.equal(at('2026-07-26T14:00Z'),null);
  assert.equal(at('2026-11-19T23:00Z'),'advent');
  assert.equal(at('2026-12-24T22:59Z'),'advent');
  assert.equal(at('2026-12-24T23:00Z'),null);
  assert.equal(eventAt(Date.UTC(2026,11,22),{season:'summer'}),null);
  assert.equal(eventAt(Date.UTC(2026,6,6),{season:'summer',weather:'snow'}),null);
  assert.equal(eventAt(Date.UTC(2026,6,6),{season:'winter'}),'advent');
  assert.equal(eventAt(Date.UTC(2026,6,6),{season:'spring'}),'easter');
});

test('climate changes remove solids and visuals together, footways remain open on every preset',t=>{
  const world={terrain,_pushOutOfPoly:CityWorld.prototype._pushOutOfPoly};
  const scene=new Scene();
  const change=(season,preset='low',pos=point(0,33))=>updateSquare(scene,world,pos,{preset,customBase:'ultra'},
    {season},{bare:season==='winter',spring:season==='spring'?1:0,autumn:0},Date.UTC(2026,6,3));
  const contact=(u,v)=>world.vinohrady.collide(point(u,v),.38,{interior:true});
  const tris=()=>scene.children[0].geometry.attributes.position.count/3;
  change('winter');
  const low=tris(), mesh=scene.children[0];
  for(const [u,v] of [[0,39],[3.42,71],[-18,34],[8.1,18]]) {
    const p=F.xz(u,v);
    assert.equal(world.vinohrady.floor(...p,Infinity),terrain.heightAt(...p)+pavingHeight);
  }
  assert.equal(world.vinohrady.floor(...F.xz(0,92),Infinity),-Infinity);
  change('winter');
  assert.equal(scene.children[0],mesh);
  assert.ok(contact(...stalls[0]));
  assert.ok(world.vinohrady.collide(point(0,4),.6,{}));
  for(let i=0;i<159;i++)assert.ok(!contact(0,1+i*.5),'central path '+i);
  for(const road of tiles[0].roads.filter(r=>!r.d&&r.t==='footway')) {
    if(!road.p.some(([x,z])=>Math.hypot(x-near[0],z-near[1])<4))continue;
    for(let i=1;i<road.p.length;i++) {
      const [x,z]=road.p[i-1],[u,v]=road.p[i];
      for(let j=0;j<=60;j++) {
        const pos={x:x+(u-x)*j/60,z:z+(v-z)*j/60};
        assert.ok(!world.vinohrady.collide(pos,.38,{interior:true}),JSON.stringify(pos));
      }
    }
  }
  change('winter','high');
  assert.equal(tris(),low);
  change('winter','custom');
  const max=tris();
  assert.ok(max>low && max<24000);
  change('winter','ultra');
  assert.equal(tris(),max);
  change('winter','ultra',point(0,170));
  assert.ok(tris()<low);
  change('spring','medium');
  assert.equal(world.vinohrady.season,'easter');
  assert.ok(scene.children[0].geometry.attributes.position.array.every(Number.isFinite));
  change('summer','medium');
  assert.equal(world.vinohrady.season,null);
  assert.ok(!contact(...stalls[0]));
  assert.equal(scene.children.length,1);
  change('summer','medium',point(0,400));
  assert.equal(scene.children.length,0);
  assert.equal(world.vinohrady,null);
  t.diagnostic('winter '+low+' tris, Ultra '+max);
});
