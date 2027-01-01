import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import {heightsFromBytes} from '../js/mapgrid.js';
import {arenaPoint as at, arenaLocal, THRESHOLD_Y, ENTRANCES} from '../js/pardubice-arena/placement.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {indexPath,pathAt}=await import('../js/realines.js');
const {landmarkOf,landmarkExtras,landmarkSolids,landmarkClear,solidHas,inLandmark,LandmarkBatch}=await import('../js/landmarks.js');
const {neighbours,forecourt}=await import('../js/pardubice-arena/surroundings/index.js');
const {skater,drum,seats,poles,garageLanes,islands,handrails,stopBin}=await import('../js/pardubice-arena/surroundings/plan.js');
const {Terrain,groundFor}=await import('../js/terrain.js');
const {GrassMask}=await import('../js/grassmask.js');
const {routePath,routeStops}=await import('../js/tiledata.js');
const {chunkKey}=await import('../js/geo.js');
const {CHUNK}=await import('../js/config.js');
const data=f=>readFileSync(new URL('../public/data/'+f,import.meta.url));
const load=f=>gunzipSync(data('regions/cz/'+f));
const tile=decodeMap(load('tiles/0_-1.atc'));
const terrain=new Terrain();
terrain.grids.set('0,-1',heightsFromBytes(load('terrain/0_-1.atg'),241));
const models=tile.buildings.filter(b=>neighbours.includes(landmarkOf(b)));
const arena=tile.buildings.find(b=>b.n==='enteria arena');
const walls=[arena,...models].flatMap(b=>landmarkSolids(b)).filter(s=>s.bot<=.5);
const blocked=(x,z)=>walls.some(s=>solidHas(s,x,z));

function clearLine(path,half) {
  for(let i=1;i<path.length;i++) {
    const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z;
    const d=Math.hypot(dx,dz),steps=Math.ceil(d/.21);
    for(let n=0;n<=steps;n++)for(const r of [-half,0,half]) {
      const px=x+n*dx/steps-r*dz/d,pz=z+n*dz/steps+r*dx/d;
      assert.ok(!blocked(px,pz),'blocked at '+JSON.stringify(arenaLocal(px,pz)));
    }
  }
}

test('the six adjacent mapped structures have unique replacements in the shipped Czech map',()=>{
  assert.equal(landmarkOf(arena).id,'pardubice-enteria-arena');
  assert.deepEqual(models.map(b=>landmarkOf(b).id).sort(),neighbours.map(l=>l.id).sort());
  assert.equal(landmarkOf(tile.buildings.find(b=>b.n==='CFIG arena')),null);
  for(const b of models) {
    const moved={...b,_lm:undefined,o:b.o.map(([x,z])=>[x+20,z])};
    assert.notEqual(landmarkOf(moved),landmarkOf(b));
  }
});

test('each piece lives in one cell and produces finite deterministic geometry',t=>{
  function collect(reverse) {
    const chunks=[];
    for(let cx=7;cx<=9;cx++)for(let cz=-9;cz<=-7;cz++) {
      const key=cx+','+cz;
      if(landmarkExtras(cx,cz,CHUNK).includes(forecourt))chunks.push({key,cx,cz,chunkOf:chunkKey,terrain,marks:new Map()});
    }
    const result={};
    for(const ctx of reverse?chunks.reverse():chunks) {
      const batch=new LandmarkBatch();
      batch.extra(forecourt,ctx);
      const s=batch.sink;
      for(const attr of [s.pos,s.nrm,s.col,s.uv,s.uv1])assert.ok(attr.every(Number.isFinite));
      for(let i=1;i<s.pos.length;i+=3)assert.ok(s.pos[i]>215 && s.pos[i]<230);
      result[ctx.key]=new Float32Array(s.pos);
    }
    return result;
  }
  const first=collect(false);
  assert.deepEqual(collect(true),first);
  const corners=Object.values(first).reduce((sum,p)=>sum+p.length/9,0);
  assert.ok(corners>1500 && corners<16000,'grounds triangles '+corners);
  const batch=new LandmarkBatch(),marks=new Map();
  for(const f of models)batch.add(landmarkOf(f),f,groundFor(f,terrain),terrain,[],{marks});
  assert.ok(batch.sink.pos.every(Number.isFinite));
  assert.ok(batch.sink.tris<12000);
  assert.ok(marks.has('arena parking') && marks.has('MALÁ HALA'));
  t.diagnostic('Grounds '+corners+' triangles, adjacent buildings '+batch.sink.tris);
});

test('entrances, mapped crossings, the path from the stop and the eastern rink walk remain open',()=>{
  const front=ENTRANCES.doors.map(p=>arenaLocal(...p));
  for(const [u,v] of [...front,arenaLocal(...ENTRANCES.shop)]) {
    clearLine([at(u,67),at(u,v+.68)],.45);
    const y=groundFor(arena,terrain);
    let last;
    for(let d=60.9;d<63.59;d+=.1) {
      const p=at(u,d);
      const level=Math.max(terrain.heightAt(...p),...landmarkSolids(arena)
        .filter(s=>s.top<3.1 && solidHas(s,...p)).map(s=>s.top+y));
      if(last===undefined)assert.ok(Math.abs(level-THRESHOLD_Y)<.025);
      else assert.ok(Math.abs(level-last)<.21);
      last=level;
    }
  }
  clearLine([[947.3,-813.1],[945.3,-824.9],at(.12,109),at(.12,70),at(-.85,66)],.5);
  clearLine([[915.9,-921.7],at(-39.5,30),at(-39.5,37),at(-32,51),at(-24,65),at(-5,68)],.42);
  clearLine([at(-21,61.29),at(-10,61.29)],.65);
  clearLine([at(121.35,66),at(121.35,11.3),at(47.4,11.3),at(44.2,2.4)],.48);
  clearLine([at(122,68.25),at(83,70.26),at(25,70),at(22,66.1),at(22,60.5)],.5);
  for(const p of [skater,drum,stopBin,...seats,...poles])assert.ok(blocked(...at(...p)));
  for(const [x] of handrails)assert.ok(blocked(...at(x,62)));
  assert.ok(inLandmark([],956.8,-854.1));
  assert.ok(inLandmark([],911.3,-925.9) && !blocked(911.3,-925.9));
  assert.ok(!inLandmark([],915.3,-919.9));
  assert.ok(landmarkClear(...at(0,81)) && !landmarkClear(...at(34,87)));
});

test('four mapped garage lanes reach the turn-around, two aisles and a bay stay open',()=>{
  const garage=tile.buildings.find(f=>f.n==='arena parking');
  const lanes=tile.roads.filter(r=>r.d && garage.o.some(([x,z])=>Math.hypot(x-r.p[0][0],z-r.p[0][1])<.08));
  assert.equal(lanes.length,4);
  for(const u of garageLanes) {
    const lane=lanes.find(r=>Math.abs(arenaLocal(...r.p[0])[0]-u)<.1);
    clearLine([...lane.p.slice().reverse(),at(u,32)],1.36);
  }
  for(const u of islands)assert.ok(blocked(...at(u,8.5)));
  clearLine([at(201,1.35),at(49.45,1.5),at(49.36,-14.15),at(177.8,-14.29)],1.36);
  clearLine([at(142,31.9),at(187,31.9)],1.36);
  clearLine([at(165,32),at(165,42)],1.32);
  assert.ok(blocked(...at(165,46)) && blocked(...at(153.3,25)));
});

test('paving clears the grass across cell edges and preserves the park',()=>{
  const chunkIndex=new Map();
  for(let cx=7;cx<=9;cx++)for(let cz=-9;cz<=-7;cz++) {
    const key=cx+','+cz;
    const buildings=models.filter(f=>chunkKey(...landmarkOf(f).at)===key);
    chunkIndex.set(key,{buildings,green:[],roads:[],water:[],rails:[],trees:[],paved:[]});
  }
  const mask=new GrassMask({chunkIndex});
  for(const key of chunkIndex.keys()) mask._build(key);
  for(const p of [skater,drum,[3,81],[3,112],[-19,61],[42,70],[91,78],[71,-18],[163,9]]) {
    assert.equal(mask.heightAt(...at(...p)),0,'paving at '+p);
  }
  assert.ok(mask.heightAt(...at(39,87))>0);
});

test('both Zimní stadion platforms and the scheduled road trajectories stay clear',()=>{
  const {rt}=JSON.parse(data('regions/cz/manifest.json')).tiles.find(t=>t.tx===0 && t.tz===-1);
  const files=rt.map(name=>decodeMap(load('routes/'+name+'.atc')));
  const refs=[];
  for(const file of files)for(const r of file.routes) {
    const call=routeStops(file,r).find(c=>c.n==='Zimní stadion');
    if(!call)continue;
    assert.ok(!blocked(call.px,call.pz));
    const path=indexPath(routePath(file,r).pts);
    if(call.px===915.9)refs.push(String(r.ref));
    const centre=[];
    for(let s=call.d-85;s<=call.d+85;s+=2) {
      const p=pathAt(path,s,{});
      centre.push([p.x,p.z]);
    }
    clearLine(centre,1.65);
  }
  assert.deepEqual(refs.sort(),['3','4','7','11','14','16','17','23','30','33'].sort());
});
