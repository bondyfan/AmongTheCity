import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { brookAt, brookField, nearest, naturalBrook, buried, brookCells } = await import('../js/water/brook.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { loadCity } = await import('../js/geo.js');
const { CityWorld } = await import('../js/city.js');
const { GrassMask } = await import('../js/grassmask.js');
const { forestSites } = await import('../js/forest-sites.js');
const { orthoQuad } = await import('../js/ortho.js');
const { encode, decode } = await import('../js/geomcodec.js');

const way={p:[[4704,60],[4916,60]],w:2.5};
const terrain={heightAt:(x,z)=>238-.032*(x-4800)+.084*(z-60),ready:()=>true,tile:4800,res:20};
async function map(ways,extra={}) {
  const data={buildings:[],trees:[],roads:[],rails:[],water:[],green:[],paved:[],waterways:ways,pois:[],...extra};
  return loadCity('data:application/json,'+encodeURIComponent(JSON.stringify(data)));
}
function draw(city,cx,cz,lod='full',ortho=false){
  const mats=makeMaterials();
  Object.assign(mats,{terrain,trees:false,facades:false,canopy:null,ground:null});
  const photo=mats.flatFar;
  if(ortho)mats.ortho={orthoGroundMesh:(i,j)=>orthoQuad(i,j,{lx:0,lz:0,S:4},terrain,photo)};
  const root=buildChunkMeshes(city,cx,cz,mats,lod);
  const surface=root.children.find(m=>m.material===mats.water);
  return {root,mats,surface};
}
test('real Zlín survey bends between nodes, keeps its pins and contains bars and pools',()=>{
  const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/28_19.atc',import.meta.url))));
  const line=tile.waterways.find(w=>w.p.some(([x,z])=>x===136224.1&&z===92184.2));
  assert.equal(line.w,2.5);
  const cells=new Map();
  brookCells(line,key=>cells.set(key,{brooks:[line]}));
  const at=z=>cells.get('1135,'+Math.floor(z/120));
  const widths=[],levels=[],offsets=[];
  for(let i=0;i<65;i++){
    const z=92119.5+i,x=136218.4+i*5.7/64.7;
    const cell=at(z),q=nearest(brookField(cell,x,z),x,z);
    offsets.push(q.cx-x);
    widths.push(q.w);
    assert.ok(q.tz<-.5);
    const mid=brookAt(cell,q.cx,q.cz,terrain);
    levels.push(mid.depth);
    assert.ok(mid.y<mid.water);
    assert.ok(mid.speed>0);
  }
  for(const a of [widths,levels,offsets])assert.ok(Math.max(...a)-Math.min(...a)>.12);
  assert.ok(nearest(brookField(at(92184.2),136224.1,92184.2),136224.1,92184.2).d<1e-6);
  assert.ok(Math.max(...offsets.map(Math.abs))<1.6);
});

test('streams alone participate, culverts stay buried and canal or river profiles remain separate',()=>{
  for(const props of [{tunnel:'culvert'},{covered:'yes'},{culvert:true},{regulated:true},{lined:true},
    {t:'canal'},{waterway:'river'},{w:6},{w:12}]){
    const f={...way,...props};
    assert.equal(naturalBrook(f),false);
    brookCells(f,()=>assert.fail('wrong layer'));
  }
  assert.ok(buried({...way,culvert:true}));
  assert.ok(naturalBrook(way));
});

test('one continuous bed across a map tile and all three detail rings, with or without ortho',async()=>{
  const city=await map([way]);
  const points=[];
  for(const cx of [39,40])for(const tier of ['full','shell','ground'])for(const photo of [false,true]){
    const {surface}=draw(city,cx,0,tier,photo);
    assert.ok(surface);
    const {position:p,color:c,uv1:u,surf:wake}=surface.geometry.attributes;
    const border=new Set();
    for(let i=0;i<p.count;i++){
      assert.ok(Number.isFinite(p.getY(i)));
      assert.ok(c.getX(i)>.5 && u.getY(i)>=2);
      if(Math.abs(p.getX(i)+cx*120+60-4800)<1e-4)
        border.add([p.getZ(i),p.getY(i),c.getX(i),c.getY(i),u.getX(i),wake.getX(i)].join(','));
    }
    assert.ok(border.size>=3);
    points.push([...border].sort());
  }
  for(const border of points)assert.deepEqual(border,points[0]);
});

test('the same channel and wakes survive the worker codec and rebuilding',async()=>{
  const city=await map([way]);
  const {root,mats,surface}=draw(city,39,0);
  const built=decode(encode(root,mats),mats);
  const sheet=built.children.find(m=>m.material===mats.water);
  assert.ok(sheet.geometry.attributes.surf.array.some(n=>n>0));
  assert.ok(sheet.geometry.attributes.uv1.getY(0)>=2);
  const other=draw(await map([way]),39,0);
  for(const attr of ['position','color','uv1','surf'])
    assert.deepEqual(surface.geometry.attributes[attr].array,other.surface.geometry.attributes[attr].array);
});

test('a stream junction has water at the shared node and no duplicate surfaces',async()=>{
  const lines=[{...way,p:[[4710,60],[4760,60],[4920,60]]},{w:1.75,p:[[4750,16],[4760,60]]}];
  const city=await map(lines);
  const cell=city.chunkIndex.get('39,0');
  assert.equal(cell.brooks.length,2);
  const {surface}=draw(city,39,0);
  const reverse=draw(await map(lines.reverse()),39,0);
  for(const name of ['position','color','surf','uv1'])
    assert.deepEqual(surface.geometry.attributes[name].array,reverse.surface.geometry.attributes[name].array);
  const p=surface.geometry.attributes.position,seen=new Set();
  for(let i=0;i<p.count;i+=3){
    const key=[0,1,2].map(j=>[p.getX(i+j),p.getZ(i+j)].join(',')).sort().join('/');
    assert.ok(!seen.has(key));
    seen.add(key);
  }
  assert.ok(brookAt(cell,4760,60,terrain).depth>.1);
});

test('a bridge deck still supports the player above the stream',async()=>{
  const bridge={p:[[4740,2],[4740,118]],w:6,t:'primary',br:1,d:1};
  const city=await map([way],{roads:[bridge]});
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,
    interiors:{supportY:()=>-Infinity},ground:{classAt:()=>0}});
  const cell=city.chunkIndex.get('39,0');
  const q=nearest(brookField(cell,4740,60),4740,60);
  const mid=brookAt(cell,q.cx,q.cz,terrain);
  const top=world.supportY(q.cx,q.cz,Infinity);
  assert.ok(top>mid.water);
  assert.equal(world.supportY(q.cx,q.cz,top),top);
  assert.equal(world.supportY(q.cx,q.cz,mid.y),mid.y);
});

test('foot support descends into the water and recovers, without outcrops or lawn over the channel',async()=>{
  const city=await map([way]);
  const cell=city.chunkIndex.get('39,0');
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,
    interiors:{supportY:()=>-Infinity},ground:{classAt:()=>0}});
  const field=brookField(cell,4740,60),q=nearest(field,4740,60);
  const mid=brookAt(cell,q.cx,q.cz,terrain);
  assert.equal(world.supportY(q.cx,q.cz,Infinity),mid.y);
  assert.ok(mid.depth>.12);
  let prev;
  for(let z=55;z<=65;z+=.10){
    const y=world.supportY(q.cx,z,Infinity);
    if(prev!=null)assert.ok(Math.abs(y-prev)<.25);
    prev=y;
  }
  assert.equal(world.heightAt(4740,48),terrain.heightAt(4740,48));
  cell.green=[{t:'wood',o:[[4680,0],[4800,0],[4800,120],[4680,120]]}];
  const grass=new GrassMask(city);
  grass.request('39,0');
  grass.step();
  assert.equal(grass.heightAt(q.cx,q.cz),0);
  for(const site of forestSites(world,39,0))for(const r of site.rocks)
    assert.ok(Math.abs(r.z-60)>r.r+1.6);
});

test('mapped lake takes precedence over a centre line, also at ground-only distance',async()=>{
  const lake={o:[[4700,39],[4789,39],[4789,81],[4700,81]],i:[]};
  const city=await map([way],{water:[lake]});
  const cell=city.chunkIndex.get('39,0');
  assert.equal(brookAt(cell,4740,60,terrain),null);
  for(const tier of ['ground','shell','full']){
    const {surface}=draw(city,39,0,tier);
    const {position:p,uv1:v}=surface.geometry.attributes;
    for(let i=0;i<p.count;i++){
      if(v.getY(i)<1.5)continue;
      assert.ok(Math.abs(p.getX(i))>38 || Math.abs(p.getZ(i))>19);
    }
  }
});

test('winter shrubs leave the active banks clear in an otherwise dense forest',async t=>{
  const {understory}=await import('../js/understory.js');
  const {climate}=await import('../js/climate.js');
  const saved={...climate};
  Object.assign(climate,{bare:true,snow:1});
  t.after(()=>Object.assign(climate,saved));
  const lines=Array.from({length:10},(_,i)=>({w:2.5,p:[[4680,6+12*i],[4800,6+12*i]]}));
  const city=await map(lines);
  const world={city,terrain,canopy:{heightAt:()=>15},surfaceY:()=>({y:240,road:false})};
  const field=brookField(city.chunkIndex.get('39,0'),4680,0);
  const gen=understory(world,4680,0,120,false,false);
  let result;
  do {result=gen.next();}while(!result.done);
  const shrubs=result.value.shrubs;
  assert.ok(shrubs.length>0);
  for(let i=0;i<shrubs.length;i+=10){
    const q=nearest(field,shrubs[i]+4680,shrubs[i+2]);
    assert.ok(!q || q.shore>=q.bank+.38);
  }
});

test('worker transport keeps the survey and sparse banks keep the identical channel',async()=>{
  const {chunkSpec}=await import('../js/chunkspec.js');
  const {makeWorkerState,buildChunkPayload}=await import('../js/meshworker.js');
  const {Terrain}=await import('../js/terrain.js');
  const city=await map([way]);
  const heights=new Terrain(4800,20);
  for(const key of ['0,0','1,0'])heights.grids.set(key,new Int16Array(heights.n**2).fill(2300));
  const mats=makeMaterials();
  Object.assign(mats,{terrain:heights,trees:false,facades:false,canopy:null,ground:null});
  const world={city,mats,terrain:heights};
  function render(sparse){
    const {spec,transfer}=chunkSpec(world,39,0,'full');
    spec.flags.sparseBanks=sparse;
    const out=buildChunkPayload(makeWorkerState(),structuredClone(spec,{transfer}));
    const root=decode(out.payload,mats);
    return {sheet:root.children.find(m=>m.material===mats.water).geometry,
      total:root.children.reduce((sum,m)=>sum+m.geometry.attributes.position.count,0)};
  }
  const full=render(false),sparse=render(true);
  for(const name of ['position','color','uv1'])
    assert.deepEqual(full.sheet.attributes[name].array,sparse.sheet.attributes[name].array);
  assert.ok(sparse.total<full.total);
});

test('releasing a tile also releases its reach over the border and restores it just once',async()=>{
  const dataURL=value=>'data:application/json,'+encodeURIComponent(JSON.stringify(value));
  const f=dataURL({tx:0,tz:0,waterways:[way],buildings:[],trees:[],roads:[],rails:[],water:[],green:[],paved:[]});
  const city=await loadCity(dataURL({tile:4800,tiles:[{tx:0,tz:0,f}]}));
  const settle=async(x,z)=>{
    await city.ensureTiles(x,z);
    for(let i=0;i<100 && city.releasing;i++)await new Promise(r=>setTimeout(r,5));
    assert.equal(city.releasing,0);
  };
  await settle(4790,60);
  const old=city.chunkIndex.get('40,0');
  const depth=brookAt(old,4800,60,terrain).depth;
  assert.equal(old.brooks.length,1);
  await settle(1e7,1e7);
  await settle(1e7,1e7);
  assert.equal(city.waterways.length,0);
  assert.equal(city.chunkIndex.get('40,0')?.brooks.length??0,0);
  await settle(4790,60);
  const next=city.chunkIndex.get('40,0');
  assert.equal(next.brooks.length,1);
  assert.equal(brookAt(next,4800,60,terrain).depth,depth);
});

test('the importer distinguishes named engineering treatments even with narrow widths',async()=>{
  const {extractTile}=await import('../scripts/lib/osm-features.mjs');
  const tags=[{waterway:'stream'},{waterway:'stream',lining:'concrete'},
    {waterway:'stream',tunnel:'culvert'},{waterway:'canal',width:'3'},
    {waterway:'river',width:'3'},{waterway:'stream',tunnel:'no'}];
  const geometry=[{lat:49.203280,lon:17.657301},{lat:49.203010,lon:17.657250}];
  const raw={owned:true,elements:tags.map((tags,id)=>({type:'way',id,geometry,tags}))};
  const {waterways:w}=extractTile(raw,28,19);
  assert.deepEqual(w.map(naturalBrook),[true,false,false,false,false,true]);
  assert.ok(buried(w[2]));
});

test('a remote owner of a long way does not reset the local course, even at negative positions',()=>{
  const long={w:2.5,p:[[-17585.1,-2179],[-16500,-1561],[13580.65,-1561]]};
  const left=brookField({brooks:[long]},-4801,-1561);
  const right=brookField({brooks:[long]},-4799,-1561);
  for(let dz=-3;dz<=3;dz+=.25) {
    const a=nearest(left,-4800,-1561+dz),b=nearest(right,-4800,-1561+dz);
    assert.ok(a && b);
    assert.deepEqual(a,b);
    assert.ok(a.tx>0 && a.s>12000);
  }
  assert.ok(left.bins.size<130);
});
