import test from 'node:test';
import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

register(new URL('./three-alias.mjs',import.meta.url));
const hooks=registerHooks({
  load(url,ctx,next) {
    const r=next(url,ctx);
    return url.endsWith('/js/meshes.js')
      ? {...r,source:Buffer.from(r.source)+'\nexport { TriSink, rnd };'} : r;
  },
});
const {TriSink,standingOn,makeMaterials,rnd,buildChunkMeshes}=await import('../js/meshes.js');
hooks.deregister();
const {Color,MeshBasicMaterial,Group,Mesh}=await import('three');
const {packVertices}=await import('../js/webgpu/geometry.js');
const {encode,decode}=await import('../js/geomcodec.js');
const {portal}=await import('../js/panel-entrance.js');
const {furnitureInto,_test}=await import('../js/furniture.js');
const {clear,streetFloor,footing}=await import('../js/street-details/ground.js');
const {litter}=await import('../js/street-details/litter.js');
const {attached}=await import('../js/street-details/objects.js');
const {chalkSun,terraceDetail,leafFan}=await import('../js/street-details/pavement.js');
const {collect,finish}=await import('../js/street-details/index.js');
const {TAG,tag}=await import('../js/street-details/kit.js');
const {chunkKey,loadCity}=await import('../js/geo.js');
const {Terrain}=await import('../js/terrain.js');
const {heightsFromBytes}=await import('../js/mapgrid.js');
const {chunkSpec,applySpec,withJunctions}=await import('../js/chunkspec.js');
const {makeWorkerState}=await import('../js/meshworker.js');
const {DecoSink}=await import('../js/propkit.js');
const {conformTerrainTile}=await import('../js/city.js');

const col=hex=>new Color(hex).toArray();
const flat={heightAt:()=>220};
const randomAt=(x,z,i)=>rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
const node=(k,x,z)=>({k,p:[[x,z]],a:0});
function street(cell,key='0,0',stand=flat) {
  const sink=new TriSink();
  furnitureInto(sink,cell,key,stand,col,randomAt,chunkKey,new DecoSink());
  return sink;
}

test('ground rejects traffic, parking bays, stairs, water, doorways, rails and chunk seams',()=>{
  const road={d:1,w:6,p:[[0,50],[100,50]]};
  const wall={o:[[49,49],[51,49],[51,51],[49,51]]};
  for(const cell of [{roads:[road]},{roads:[{...road,d:0,t:'steps'}]},{rails:[road]},
    {water:[wall]},{buildings:[wall]},{pools:[wall]},{barriers:[road]},
    {paved:[{...wall,t:'parking'}]},{furniture:[node('bench',50,50)]}]) {
    assert.equal(clear(cell,null,null,50,50,.22),false);
  }
  assert.equal(clear({roads:[{...road,_bays:[50,-1]}]},null,null,50,54,.22),false);
  const path={...road,d:0,w:1.8,t:'footway'};
  assert.equal(clear({roads:[path]},null,null,50,51.04,.22),false);
  assert.equal(clear({roads:[path]},null,null,50,51.6,.22),true);
  const _vg={ds:100,n:2,w:[[27,27],[0,0]],t:[[1,1],[0,0]],d:[[0,0],[0,0]],u:[1,1]};
  assert.equal(clear({roads:[{...road,_vg}]},null,null,50,54.56,.12),false);
  assert.equal(clear({roads:[{...road,_vg}]},null,null,50,56,.12),true);
  assert.equal(clear({},null,null,119.9,54,.22),false);
  assert.equal(clear({},null,null,50,54,.22),true);
  assert.equal(footing((x,z)=>x<50 ? 220 : 220.16,50,50,.21,220),undefined);
  assert.equal(footing(x=>220+(x-50)*.02,50,50,.21,220),220);
});

test('sample the actual plaza and sloped fixed geometry without a second drape',()=>{
  const sink=new TriSink();
  sink.ground=flat;
  sink.tri(0,.1,0,0,.1,5,5,.1,0,1,1,1);
  const mark=sink.mark();
  sink.tri(0,220.12,0,0,220.12,5,5,220.22,0,1,1,1);
  sink.fixFrom(mark);
  const floor=streetFloor(null,sink,[],null);
  sink.tri(0,220.3,0,0,220.3,5,5,220.3,0,1,1,1);
  assert.ok(Math.abs(floor.near(1,1,flat)(1,1)-220.14)<1e-6);
  const base=new TriSink();
  base.tri(0,220.2,0,0,220.2,5,5,220.2,0,1,1,1);
  const plaza=streetFloor(null,new TriSink(),[base.geo()],null);
  assert.ok(Math.abs(plaza.near(1,1,flat)(1,1)-220.2)<.0001);
});

test('one household group per recycling row, cardboard only at paper, varied small litter at bins',()=>{
  for (const k of ['recycling','bin']) {
    const seen=new Set();
    for(let i=0;i<120;i++) {
      const x=15+i*.63,z=43.7, rnd=j=>randomAt(x,z,j);
      const f=node(k,x,z);
      if(k==='bin') f._bin=['park','post','transit','iron'][i%4];
      const model=_test.PROPS[k](new TriSink(),x,220,z,0,col,null,rnd,false,f);
      const row=k==='recycling'?model:null,bin=k==='bin'?model:null;
      const sink=new TriSink();
      const style=litter({x,y:220,z,h:0,f,rnd,row,bin},{cell:{furniture:[f]},sink,col,stand:flat});
      seen.add(style);
      assert.ok(sink.mark()>0 && sink.mark()/9<=200);
      assert.ok(sink.pos.every(Number.isFinite));
      if(bin) assert.ok(sink.pos.every((v,j)=>j%3!==0 || Math.abs(v-x)>bin.half));
      const ys=sink.pos.filter((v,j)=>j%3===1);
      assert.ok(Math.min(...ys)>=219.96 && Math.max(...ys)<220.48);
      if(style==='boxes') {
        assert.ok(row.paper!=null);
        const first=sink.pos.slice(0,36).filter((v,j)=>j%3===0);
        const centre=(Math.min(...first)+Math.max(...first))/2;
        assert.ok(Math.abs(centre-x-row.paper)<.19);
      }
    }
    assert.deepEqual([...seen].sort(),k==='bin'?['bottle','cup','wrapper']:['bottle','boxes','cup','sack','wrapper']);
  }
  const compact=_test.PROPS.recycling(new TriSink(),1304.2,220,-591.7,0,col,null,()=>.5);
  assert.deepEqual(compact,{compact:true,offsets:[-.52,0,.52],paper:-.52});
});

test('same locations after reordering and reload, capped per chunk, dry and clean cases retained',()=>{
  const queue=[];
  let clean=0;
  for(let i=0;i<400;i++) {
    const x=8+5*(i%20),z=8+5*(i/20|0),f=node('bench',x,z);
    const n=queue.length;
    collect(queue,f,x,220,z,0,j=>randomAt(x,z,j));
    if(n===queue.length) clean++;
  }
  assert.ok(clean>325 && clean<380);
  const render=q=>{
    const sink=new TriSink();
    finish(q,{cell:{},sink,col,stand:flat},'0,0');
    return sink;
  };
  const a=render(queue.slice()), b=render(queue.slice().reverse());
  assert.deepEqual(a,b);
  assert.ok(a.mark()>0 && a.mark()/9<=9*42);
  const cell={furniture:[node('bench',50,50),node('bin',72,16)]};
  assert.equal(street(cell,'1,1').mark(),0);
  assert.deepEqual(street(cell),street(structuredClone(cell)));
});

test('seat edges, free hoops, plinths and paper flyers stay in their host footprints',()=>{
  for (const k of ['bench','bikerack','shelter','memorial','cross','picnic','cabinet']) {
    for(const n of [.2,.8]) {
      const sink=new TriSink(), f=node(k,55,60);
      const cabinet={x:55,y:220,z:60,w:.92,height:1.23};
      const kind=attached({f,x:55,y:220,z:60,h:0,rnd:()=>n,seat:.45,half:1,cabinet},{sink,col});
      assert.ok(kind && sink.mark()/9<=120);
      for(let i=0;i<sink.mark();i+=3) {
        const u=sink.pos[i]-55,y=sink.pos[i+1]-220,v=sink.pos[i+2]-60;
        assert.ok(Number.isFinite(u+y+v));
        if(k==='bench') assert.ok(Math.abs(u)>.65 && Math.abs(u)<.79 && y>.449 && Math.abs(v)<.21);
        if(k==='bikerack') assert.ok(u<-.2 && Math.abs(v)<.3 && y>.5);
        if(k==='shelter') assert.ok(Math.abs(u)<1 && Math.abs(v)<.16 && y>.44 && y<.6);
        if(k==='cross'||k==='memorial') assert.ok(v>.25 && v<.425 && y>.21);
        if(k==='cabinet') assert.ok(Math.abs(u)>.429 && Math.abs(v)<.13 && y<1.17);
      }
    }
  }
});

test('chalk, leaves and terrace items are anchored to their own surfaces',()=>{
  const cell={green:[{t:'playground'}],roads:[]};
  const sink=new TriSink();
  for(let i=0;i<15;i++) cell.roads.push({p:[[15,20+i*4],[36,20+i*4]],t:'footway',w:2.5,_home:'0,0'});
  assert.equal(chalkSun({cell,sink,col,stand:flat},'0,0'),'sun');
  assert.ok(sink.ln.every((v,i)=>i%2===0 || v===TAG.chalk));
  assert.ok(sink.nrm.every((v,i)=>i%3!==1 || v>.99));
  assert.equal(chalkSun({cell,sink,col,stand:flat},'1,0'),undefined);
  const fans=[];
  let leaves=false;
  for(let i=0;i<80 && !leaves;i++) leaves=leafFan(sink,i,42,.69,(u,v)=>[u,v,220],.03,col,fans);
  assert.ok(leaves && sink.ln.includes(TAG.leaf));
  assert.equal(leafFan(sink,...fans[0],.69,(u,v)=>[u,v,220],.03,col,fans),false);
  for (const trade of ['pub','cafe']) {
    const s=new TriSink(), plan={spots:[[25,50]],fx:1,fz:0};
    const placed=[];
    let added, x=10;
    for(;x<40&&!added;x++) added=terraceDetail(s,{},flat,col,plan,x,50,trade,null,placed);
    assert.equal(added,trade==='pub'?'crate':'bowl');
    plan.spots[0][0]+=.02;
    assert.equal(terraceDetail(s,{},flat,col,plan,x-1,50,trade,null,placed),undefined);
    assert.ok(s.mark()/9<=230);
    assert.ok(s.pos.every((v,i)=>i%3!==2 || v>50.25 && v<50.75));
  }
});

test('doormat stays above the landing, clear of the stair nosing, at both entrance detail levels',()=>{
  function mats(seed,detailed) {
    const parts=[];
    portal((...a)=>{parts.push(a);return a;},{seed,cores:detailed},1.42,2.1);
    return parts.filter(a=>[0x383531,0x896144,0x74533d,0x433832].includes(a[6]));
  }
  const near=mats(14,true);
  assert.equal(near.length,6);
  assert.deepEqual(near.slice(0,2),mats(14,false));
  assert.equal(mats(16,true).length,0);
  for(const [x,y,z,w,h,d] of near) {
    assert.ok(Math.abs(x)+w/2<.71 && z-d/2>.16 && z+d/2<.73);
    assert.ok(y-h/2>=-.011 && y+h/2<=.009);
  }
});

test('weather markings survive the geometry codec and the WebGPU vertex packing',()=>{
  const g=new Group(), sink=new TriSink(), mats={flat:new MeshBasicMaterial()};
  const codes=Object.values(TAG);
  for(let i=0;i<720;i++) {
    const mark=sink.mark();
    sink.tri(0,0,0,0,0,1,1,0,0,1,1,1);
    tag(sink,mark,codes[i%4]);
  }
  g.add(new Mesh(sink.geo(),mats.flat));
  const copy=decode(encode(g,mats),mats);
  for(const group of [g,copy]) {
    const {geometry}=group.children[0];
    const data=packVertices(geometry.attributes);
    for(let i=0;i<2160;i++) {
      assert.equal(data[i*12+3],7);
      assert.equal(data[i*12+7],Math.fround(codes[Math.floor(i/3)%4]));
    }
    geometry.dispose();
  }
  mats.flat.dispose();
});

test('Pardubice, real survey and height grid agree across worker transfer and ordinary chunk rebuild',async t=>{
  const local=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const root='data/regions/cz/',path=root+'manifest.json',manifest=JSON.parse(local(path));
  manifest.tiles=manifest.tiles.filter(r=>r.tx===0 && r.tz===-1);
  t.mock.method(globalThis,'fetch',async url=>new Response(url===path ? JSON.stringify(manifest) : local(url)));
  const city=await loadCity(path);
  await city.mapPropsReady;
  await city.ensureTiles(1400,-600);
  const terrain=new Terrain();
  terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(local(root+'terrain/0_-1.atg')),terrain.n));
  conformTerrainTile(terrain,city,0,-1);
  const mats=Object.assign(makeMaterials(),{terrain,facades:false,trees:false,ground:null,canopy:null,
    hidden:new Set(),brandMat:()=>new MeshBasicMaterial()});
  const cx=8,cz=-6,key=cx+','+cz;
  const {spec,transfer}=chunkSpec({city,terrain,mats},cx,cz,'full');
  const worker=applySpec(structuredClone(spec,{transfer}),makeWorkerState().cache);
  function details(city,mats) {
    const cell=city.chunkIndex.get(key);
    const batch=street(cell,key,standingOn(cell,key,mats.terrain));
    assert.deepEqual(batch.fixed,[0,batch.mark()]);
    assert.ok(batch.ln.includes(TAG.cloth));
    const group=buildChunkMeshes(city,cx,cz,mats);
    const streetMesh=group.children.find(o=>o.userData.streetEnd!=null);
    assert.ok(streetMesh.castShadow && streetMesh.receiveShadow);
    const {position,uv,color}=streetMesh.geometry.attributes;
    const points=[], bottles=[], pet=col(0x95bfb9).map(Math.fround);
    for(let i=streetMesh.userData.streetEnd;i<position.count;i++) {
      if(uv.getY(i)===Math.fround(TAG.cloth)) points.push(position.getX(i),position.getY(i),position.getZ(i));
      if(color.getX(i)===pet[0] && color.getY(i)===pet[1] && color.getZ(i)===pet[2])
        bottles.push(position.getX(i),position.getY(i),position.getZ(i));
    }
    assert.ok(points.length>0);
    // Both the recycling row and the litter basket have a PET bottle.
    // These are the vertices on the final pavement after rebasing.
    assert.ok(bottles.length>=2*12*9);
    group.traverse(o=>{if(!o.isInstancedMesh)o.geometry?.dispose();});
    return {points,bottles,pos:batch.pos};
  }
  const a=details(city,mats);
  const b=withJunctions(worker.junctions,worker.clusters,()=>details(worker.city,worker.mats));
  assert.deepEqual(a,b);
});
