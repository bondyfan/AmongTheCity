import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { villa, villaAt } from '../js/heist-route.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { roadGradeY }=await import('../js/geo.js');
const { Terrain, groundFor }=await import('../js/terrain.js');
const { LandmarkBatch, landmarkOf, landmarkSolids, solidHas, landmarkClear }=await import('../js/landmarks.js');
const { castle }=await import('../js/kuneticka/index.js');
const { gateFloor }=await import('../js/kuneticka/bailey.js');
const { curtainContact }=await import('../js/kuneticka/curtain.js');
const { HillView }=await import('../js/kuneticka/horizon.js');
const { Vector3 }=await import('three');
const data=path=>readFileSync(new URL('../public/data/'+path,import.meta.url));
const packed=path=>gunzipSync(data('regions/cz/'+path));
const map=decodeMap(packed('tiles/0_-2.atc'));
const terrain=new Terrain();
terrain.grids.set('0,-2',heightsFromBytes(packed('terrain/0_-2.atg'),terrain.n));
const parts=tile=>tile.buildings.filter(f=>castle.includes(landmarkOf(f)));
const buildings=parts(map);
const hit=(x,z)=>buildings.some(f=>landmarkSolids(f).some(s=>!s.bot && solidHas(s,x,z)));

test('Each surveyed part replaces exactly one building in both map editions',()=>{
  const keys=tile=>parts(tile).map(f=>landmarkOf(f).id).sort();
  const expected=castle.map(m=>m.id).sort();
  assert.deepEqual(keys(map),expected);
  assert.deepEqual(keys(JSON.parse(data('tiles/0_-2.json'))),expected);
  for(const f of buildings) assert.equal(landmarkOf(structuredClone(f)),landmarkOf(f));
});

test('The detailed and distant castle use the same roof lines and foundations',()=>{
  let detailed=0,shells=0;
  for(const f of buildings) {
    const m=landmarkOf(f),g=groundFor(f,terrain);
    assert.ok(Math.abs(g-m.datum)<.15,m.id+' ground '+g);
    const build=(part,y)=>{
      const batch=new LandmarkBatch();
      batch.add(part,f,y,terrain);
      const {sink}=batch;
      assert.ok(sink.pos.every(Number.isFinite));
      assert.ok([...sink.uv,...sink.uv1].every(v=>v>=0 && v<=1));
      const heights=sink.pos.filter((_,i)=>i%3===1);
      assert.ok(Math.min(...heights)<=g,m.id);
      return {top:Math.max(...heights),count:sink.tris};
    };
    const near=build(m,g),far=build(m.shellModel,m.datum);
    assert.ok(Math.abs(near.top-far.top)<1.25,m.id);
    assert.ok(near.top>=g+m.top-.02);
    if(m.id==='kuneticka-vez') assert.ok(near.top>344 && near.top<348);
    detailed+=near.count;shells+=far.count;
  }
  assert.ok(shells<detailed*.4 && detailed<18000);
});

test('The uphill road, both gates and the palace portal connect to the open court',()=>{
  const path=[[4139.7,-5416],[4116.8,-5421.1],[4100.7,-5423.6],[4082.6,-5425.1],
    [4041.4,-5424.5],[4017.2,-5421.4],[4011.3,-5420.8],[3999.7,-5414.6],[3997.6,-5411.8],
    [3994.5,-5401.4],[3994.1,-5400.1],[3995.1,-5396.3],[3997.6,-5393.4],
    [4007.8,-5387.8],[4023.8,-5380.8],[4062.4,-5378.9],[4076,-5378.7],[4080,-5376]];
  let previous;
  for(let i=1;i<path.length;i++) {
    const [a,b]=path[i-1],[c,d]=path[i],n=Math.ceil(2*Math.hypot(c-a,d-b));
    for(let j=0;j<=n;j++) {
      const x=a+(c-a)*j/n,z=b+(d-b)*j/n,y=terrain.heightAt(x,z);
      const point=x.toFixed(2)+','+z.toFixed(2);
      assert.ok(previous==null||Math.abs(y-previous)<.22,point+' terrain step');
      previous=y;
      assert.equal(hit(x,z),false,point+' building');
      assert.equal(curtainContact(map,terrain,{x,z},.36,y+.3),false,point+' wall');
    }
  }
  for(const [x,z] of [[4014,-5417.8],[3992,-5407],[4067,-5375],[4090,-5365],[4045,-5392]]) {
    assert.ok(hit(x,z),'missing solid at '+x+','+z);
  }
  assert.ok(curtainContact(map,terrain,{x:4087.5,z:-5427.1},.35));
  assert.ok(landmarkClear(4081,-5377));
});

test('The graded walk meets the ground on both sides of each gate',()=>{
  for (const [x,z] of [[4012.2,-5420.9],[3995.6,-5405.2]]) {
    assert.equal(gateFloor(terrain,x,z),terrain.heightAt(x,z)+.09);
  }
  assert.equal(gateFloor(terrain,4014,-5417.8),null);
  const ends=[[4143.5,-5459.1],[4011.3,-5420.8],[3994.5,-5401.4],[4013.5,-5385.3]];
  for(const [x,z] of ends) {
    const r=map.roads.find(r=>r.p[0][0]===x && r.p[0][1]===z);
    for(const [px,pz] of [r.p[0],r.p.at(-1)]) {
      const y=roadGradeY(r,px===x?0:Infinity,terrain);
      assert.ok(Math.abs(y-terrain.heightAt(px,pz))<.035,[px,pz,y]);
    }
  }
});

test('The south cut stays steep and the Last Train drive stays on the original survey',()=>{
  assert.ok(terrain.heightAt(4036,-5350)-terrain.heightAt(4036,-5320)>30);
  const old=new Terrain();
  old.grids=terrain.grids;old.stamps=null;
  for(const [x,z] of [...villa.road,...Array.from({length:51},(_,i)=>{
    const p=villaAt(i);return [p.x,p.z];
  })]) {
    assert.equal(terrain.heightAt(x,z),old.heightAt(x,z));
    assert.equal(landmarkClear(x,z),false);
    assert.equal(hit(x,z),false);
  }
  assert.equal(landmarkOf(map.buildings.find(b=>b.n==='Perníková chaloupka')),null);
});

test('The rampart meadow survives the change to distant ground and yields to snow',async()=>{
  const { summitGround }=await import('../js/kuneticka/surface.js');
  const { shader }=await import('../js/webgpu/shaders.js');
  const near=shader.indexOf('let farGround=');
  const far=shader.indexOf('base=farGround;',near);
  const end=shader.indexOf('base=cropBed(',far);
  assert.ok(near>=0 && far>near && end>far);
  assert.ok(summitGround.trim() && shader.slice(far,end).includes(summitGround));
  const [full,limit]=summitGround.match(/smoothstep\(([.\d]+),([.\d]+),distance\)/).slice(1).map(Number);
  const view=Math.hypot(4230-4080,343-315,-5293+5372);
  assert.ok(view<full && full<limit);
  assert.match(summitGround,/textureSampleGrad\(paving,/);
  assert.match(summitGround,/1\.-smoothstep\(0\.,[.\d]+,frame\.weather\.x\)/);
});

test('A single distant hill fades in before streaming ends and fades out beyond Pardubice',()=>{
  const view=new HillView(),world={terrain,viewChunks:6,shellChunks:0},camera={position:new Vector3(),far:5200};
  const get=d=>{
    camera.position.set(4020,285,-5390+d);
    return view.visible(world,camera,{intersectsSphere:()=>true},{edgeFar:633.6},{fog:0});
  };
  assert.equal(get(350),null);
  const m=get(465);
  assert.ok(m.userData.cover>0 && m.userData.cover<1);
  assert.equal(get(6600),m);
  assert.equal(m.userData.cover,1);
  assert.ok(m.position.distanceTo(camera.position)<camera.far);
  assert.equal(get(8600),null);
});
