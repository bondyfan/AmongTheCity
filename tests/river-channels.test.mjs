import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { Terrain } from '../js/terrain.js';
import { loadCity, chunkKey } from '../js/geo.js';
import { brookAt, brookField, nearest } from '../js/water/brook.js';
import { naturalChannel } from '../js/water/brook-survey.js';
import { BankContact } from '../js/water/bank-contact.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { buildChunkMeshes, makeMaterials, waterLevelAt } = await import('../js/meshes.js');
const { CityWorld } = await import('../js/city.js');
const { GrassMask } = await import('../js/grassmask.js');
const { encode,decode } = await import('../js/geomcodec.js');
const { orthoQuad } = await import('../js/ortho.js');

const flat={heightAt:()=>218,ready:()=>true,tile:4800,res:20};
const river={w:12,p:[[4700,60],[4910,60]]};
function map(waterways,extra={}) {
  const data={buildings:[],trees:[],roads:[],rails:[],water:[],green:[],paved:[],waterways,pois:[],...extra};
  return loadCity('data:application/json,'+encodeURIComponent(JSON.stringify(data)));
}
function draw(city,cx,cz,terrain=flat,lod='full',ortho=false) {
  const mats=Object.assign(makeMaterials(),{terrain,trees:false,facades:false,canopy:null,ground:null});
  if(ortho)mats.ortho={orthoGroundMesh:(i,j)=>orthoQuad(i,j,{lx:0,lz:0,S:4},terrain,mats.flatFar)};
  const root=buildChunkMeshes(city,cx,cz,mats,lod);
  const surface=root.children.find(m=>m.material===mats.water);
  return {root,mats,surface};
}
function worldWith(city,terrain) {
  return Object.assign(Object.create(CityWorld.prototype),{city,terrain,
    interiors:{supportY:()=>-Infinity},ground:{classAt:()=>0}});
}
const at=(city,x,z)=>city.chunkIndex.get(chunkKey(x,z));
const bytes=(name)=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+name,import.meta.url)));

test('real Zlín 12 m reach has two walkable slopes, exposed gravel and a submerged bed',async()=>{
  const tile=decodeMap(bytes('tiles/28_19.atc'));
  const line=tile.waterways.find(w=>w.p.some(([x,z])=>x===134977 && z===95314.9));
  assert.equal(line.w,12);
  const city=await map([line]);
  const terrain=new Terrain();
  terrain.grids.set('28,19',heightsFromBytes(bytes('terrain/28_19.atg'),241));
  const world=worldWith(city,terrain),widths=[],edges=[];
  let maxStep=0;
  for(let z=95360;z<95460;z+=2) {
    const x=134977+(z-95314.9)*5.2/189.5;
    let last,wet=0,left=Infinity,right=-Infinity,bank=0;
    for(let i=-135;i<=135;i++) {
      const px=x+i*.1, cell=at(city,px,z), q=brookAt(cell,px,z,terrain);
      const y=world.supportY(px,z,Infinity);
      if(last!=null)maxStep=Math.max(maxStep,Math.abs(y-last));
      last=y;
      if(!q) continue;
      assert.ok(Math.abs(y-q.y)<.001);
      if(q.depth>0) {
        assert.ok(y<q.water);
        left=Math.min(i,left);right=Math.max(i,right);wet++;
      } else bank++;
    }
    assert.ok(bank>48);
    assert.equal(right-left+1,wet);
    widths.push(wet/10);edges.push(left/10);
  }
  assert.ok(Math.min(...widths)>9 && Math.max(...widths)<14);
  assert.ok(Math.max(...edges)-Math.min(...edges)>.44);
  assert.ok(maxStep<.16,'10 cm step '+maxStep);
  const {root,mats,surface}=draw(city,1124,795,terrain);
  assert.ok(surface.geometry.attributes.uv1.array.some(n=>n>1.5));
  const bed=root.children.find(m=>m.material===mats.flat && m.geometry.attributes.uv?.array.some(n=>n<=-3));
  assert.ok(bed);
  const {uv,normal}=bed.geometry.attributes;
  let count=0;
  for(let i=0;i<uv.count;i++) if(uv.getY(i)<=-3 && uv.getY(i)>=-4) {
    count++;
    assert.ok(normal.getY(i)>.42,'bank faces up '+normal.getY(i));
  }
  assert.ok(count>1000);
  console.log('Zlin',JSON.stringify({sections:widths.length,width:[Math.min(...widths),Math.max(...widths)],maxStep,vertices:count}));
});

test('line-only rivers span adjoining cells and keep identical water at every detail level',async()=>{
  const city=await map([river]),seams=[];
  for(const cx of [39,40])for(const tier of ['full','shell','ground'])for(const photo of [false,true]){
    const {root,surface}=draw(city,cx,0,flat,tier,photo);
    const {position:p,uv1:v}=surface.geometry.attributes;
    const seam=new Set();
    for(let i=0;i<p.count;i++){
      assert.ok(v.getY(i)>=2);
      assert.ok(Math.abs(p.getY(i)-216.8)<.001);
      if(Math.abs(p.getX(i)+root.position.x-4800)<1e-4)
        seam.add([p.getZ(i),p.getY(i),v.getX(i)].join(','));
    }
    assert.ok(seam.size>=6);
    seams.push([...seam].sort());
  }
  for(const seam of seams)assert.deepEqual(seam,seams[0]);
});

test('a river alongside a cell border reaches across it with grass rooted above the wet edge',async()=>{
  const city=await map([{...river,p:[[4680,118],[4920,118]]}],{
    green:[{t:'grass',o:[[4680,90],[4820,90],[4820,150],[4680,150]]}]});
  const mask=new GrassMask(city);
  mask.request('39,1');mask.step(1000);
  for(const z of [120,121,122]){
    const q=brookAt(at(city,4745,z),4745,z,flat);
    assert.ok(q.depth>0);
    assert.equal(mask.heightAt(4745,z),0);
  }
  const water=draw(city,39,1).surface;
  assert.ok(water.geometry.attributes.position.count>10);
  assert.equal(brookAt(at(city,4745,134),4745,134,flat),null);
});

test('the dry turf fades across the bank edge without losing the aerial texture in transit',async()=>{
  const city=await map([river]);
  const {root,mats}=draw(city,39,0,flat,'full',true);
  for(const group of [root,decode(encode(root,mats),mats)]) {
    const ground=group.children.find(m=>m.material===mats.flatFar);
    const {position,uv,uv1}=ground.geometry.attributes;
    assert.equal(uv.count,position.count);
    assert.equal(uv1.count,position.count);
    let rim=0,fade=0,clear=0;
    for(let i=0;i<position.count;i++){
      assert.ok(uv.getX(i)>=0 && uv.getX(i)<=.251 && uv.getY(i)>=.749 && uv.getY(i)<=1);
      const w=uv1.getX(i);
      assert.ok(w>=0 && w<=1);
      assert.ok(uv1.getY(i)>=w && uv1.getY(i)<=1);
      if(w===1) rim++;
      else if(w===0) clear++;
      else fade++;
    }
    assert.ok(rim>0 && fade>0 && clear>0);
  }
});

test('a narrow tributary meets a wider line without a dry ridge or sudden level change',async()=>{
  const tributary={w:2.5,p:[[4750,10],[4750,60]]};
  const guide=brookField({brooks:[tributary]},4750,47);
  const city=await map([{...river,p:[[4700,60],[4750,60],[4910,60]]},tributary]);
  let prev;
  for(let z=47;z<=60.001;z+=.1) {
    const {cx,cz}=nearest(guide,4750,z);
    const q=brookAt(at(city,cx,cz),cx,cz,flat);
    assert.ok(q && q.depth>0, `dry stream bed at ${cx}, ${cz}`);
    if(prev) {
      assert.ok(Math.abs(q.water-prev.water)<.08);
      assert.ok(Math.abs(q.y-prev.y)<.16);
    }
    prev=q;
  }
});

test('a true mouth opens the natural rim, meets the polygon level and leaves the rest intact',async()=>{
  const lake={o:[[4750,13],[4790,13],[4790,106],[4750,106]],i:[]};
  const city=await map([river],{water:[lake]});
  const cell=at(city,4750,60), level=waterLevelAt(cell.water[0],4750,60,flat);
  const q=brookAt(cell,4749.95,60,flat);
  assert.ok(Math.abs(q.water-level)<.001);
  assert.equal(brookAt(cell,4770,60,flat),null);
  const {root,mats,surface}=draw(city,39,0);
  const {position:p,uv1}=surface.geometry.attributes;
  let joined=0;
  for(let i=0;i<p.count;i++) {
    if(uv1.getY(i)<1.5)continue;
    const x=p.getX(i)+root.position.x;
    assert.ok(x<4750.03 || x>=4789.97);
    if(Math.abs(x-4750)<.01){
      assert.ok(Math.abs(p.getY(i)-level)<.002);
      joined++;
    }
  }
  assert.ok(joined>4);
  const group=decode(encode(root,mats),mats);
  const contact=new BankContact({built:new Map([['39,0',group]]),terrain:flat});
  assert.ok(!contact.dryAt(4750.18,60,level));
  assert.ok(contact.dryAt(4750.18,91,level));
});

test('river axes wholly inside a mapped body do not carve a second river or an island',async()=>{
  const line={w:12,p:[[4710,60],[4780,60]]};
  const lake={o:[[4701,57],[4788,57],[4788,66],[4701,66]],i:[[[4733,59],[4740,59],[4740,62],[4733,62]]]};
  const city=await map([line],{water:[lake]});
  const cell=at(city,4750,60),field=brookField(cell,4750,60);
  assert.equal(nearest(field,4750,56),null);
  assert.equal(brookAt(cell,4735,60,flat),null);
  for(const lod of ['full','shell','ground']){
    const {surface}=draw(city,39,0,flat,lod);
    if(lod==='ground') assert.equal(surface,undefined);
    else assert.ok(!surface.geometry.attributes.uv1.array.some(n=>n>1.5));
  }
});

test('a declared river gets a bank but lined channels and culverts stay separate',async()=>{
  for(const f of [{w:6},{w:12},{w:3,waterway:'river'},{w:19},{w:4.5}]){
    assert.ok(naturalChannel({...river,...f}));
  }
  for(const f of [{lined:true},{lining:'concrete'},{regulated:true},{t:'canal'},{tunnel:'culvert'}]){
    const line={...river,...f};
    assert.equal(naturalChannel(line),false);
    const c=await map([line]);
    assert.ok(!at(c,4740,60)?.brooks?.length);
  }
});

test('a mouth on the far side of a tile seam cannot pull the water apart',async()=>{
  const lake={o:[[4803,25],[4930,25],[4930,95],[4803,95]],i:[]};
  const city=await map([river],{water:[lake]});
  const west=at(city,4799,60),east=at(city,4801,60);
  assert.equal(west.water.length,0);
  assert.equal(east.water.length,1);
  const a=brookAt(west,4800,60,flat),b=brookAt(east,4800,60,flat);
  assert.ok(a && b);
  assert.equal(a.water,b.water);
  assert.equal(a.y,b.y);
  assert.ok(a.water>217.5);
});

test('a stream ending exactly on either edge adopts the lake level in both directions',async()=>{
  const water=[{o:[[4740,20],[4780,20],[4780,97],[4740,97]],i:[]}];
  for(const [x,dir] of [[4740,-1],[4780,1]])for(const reverse of [false,true]){
    const p=[[x+dir*27,60],[x,60]];
    const city=await map([{w:2.5,p:reverse?p.reverse():p}],{water});
    const cell=at(city,x,60);
    assert.equal(brookField(cell,x,60).mouths.length,1);
    const q=brookAt(cell,x+dir*.06,60,{heightAt:()=>218});
    assert.ok(q.depth>0);
    assert.ok(Math.abs(q.water-217.65)<.002);
  }
});
