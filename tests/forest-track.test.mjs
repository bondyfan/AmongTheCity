import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register(new URL('./three-alias.mjs', import.meta.url));

const { readMap } = await import('../js/mapcodec.js');
const { CityWorld } = await import('../js/city.js');
const { TreeSolids } = await import('../js/treesolid.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { chunkSpec, applySpec, withJunctions } = await import('../js/chunkspec.js');
const { treeRoads, inTreeRoad } = await import('../js/tree-roads.js');
const { mappedTree, treeSpec } = await import('../js/treeshapes.js');
const { distant } = await import('../js/woodland.js');
const { understory } = await import('../js/understory.js');
const { climate } = await import('../js/climate.js');
const { nearestSeg } = await import('../js/roadsegments.js');
const { trackFinish, trackedLayer } = await import('../js/forest-track.js');
const { SURF } = await import('../js/surfaces.js');
const { snowCover } = await import('../js/snow-contact.js');
const { GroundContact } = await import('../js/ground-contact.js');

const track = (p, more) => ({t:'track', d:0, v:0, p, w:3, _home:'0,0', _id:75, ...more});
const site = (x,z,i) => ({p:[[x,z,1,13]], _id:i+1, _home:'0,0'});
const cell = (roads=[]) => ({roads,rails:[],buildings:[],green:[],water:[],paved:[],
  trees:[],signs:[],crossings:[],furniture:[],barriers:[],power:[],calming:[]});
const terrain = {ready:()=>true,heightAt:()=>200,res:20};
function world(cells) {
  return Object.assign(Object.create(CityWorld.prototype),{
    city:{chunkIndex:new Map(cells), tile:4800, pois:[], waterways:[]},
    mats:Object.assign(makeMaterials(),{trees:true, lamps:false, facades:false, hidden:new Set()}),
    terrain, ground:{classAt:()=>0}, trunks:new TreeSolids(), built:new Map(), _inflight:new Map()
  });
}
function mount(w,g,key='0,0',check=false) {
  w.built.set(key,g);
  w._registerTrees(key,g,check);
}
function release(g) { g.traverse(o=>o.geometry?.dispose()); }
function collect(iter) {
  let item;
  do item=iter.next(); while(!item.done);
  return item.value;
}

test('Pindula: asphalt track with traffic disabled clears mapped, woodland and canopy trunks in both meshers',async()=>{
  const url = new URL('../public/data/regions/cz/tiles/29_19.atc',import.meta.url);
  const tile = await readMap(new Response(readFileSync(url)),url.href);
  const r = tile.roads.find(r=>r.p[0][0]===139750.7 && r.t==='track');
  assert.equal(r.d,0);
  assert.equal(r.s,'asphalt');
  const cx=1165,cz=787,key='1165,787',X=cx*120,Z=cz*120;
  const local=cell([{...r,w:r.w+.5,_id:1,_home:'1164,787'}]);
  local.green.push({t:'wood',o:[[X,Z],[X+120,Z],[X+120,Z+120],[X,Z+120]],_id:456,_home:'1164,787'});
  local.trees.push({...site(139845.8,94506.1,21),_home:key});
  const w=world([[key,local]]);
  const {spec}=chunkSpec({city:w.city,mats:w.mats},cx,cz,'full',null);
  const posted=applySpec(structuredClone(spec),{});
  const worker=withJunctions(posted.junctions,posted.clusters,()=>buildChunkMeshes(posted.city,cx,cz,posted.mats));
  const here=buildChunkMeshes(w.city,cx,cz,w.mats);
  assert.deepEqual(worker.getObjectByName('trees-far').instanceMatrix.array,here.getObjectByName('trees-far').instanceMatrix.array);
  // The receiving client restores the material identity before registering
  // a worker batch with the trunk grid.
  worker.getObjectByName('trees-far').material=w.mats.crown;
  const canopy={ready:()=>true,heightAt:()=>18};
  local.green=[];
  const raster=buildChunkMeshes(w.city,cx,cz,{...w.mats,canopy});
  for (const g of [here,worker,raster]) {
    mount(w,g,key);
    const out=[],hit={};
    const n=w.trunks.near(X+60,Z+60,100,undefined,out);
    assert.ok(n>30,'retain surrounding wood');
    for(let i=0;i<3*n;i+=3) {
      nearestSeg(r,out[i],out[i+1],15,hit);
      assert.ok(hit.d>1.5+out[i+2]+.7,'including the collision cylinder');
    }
    release(g);
  }
});

test('both ends, the bank of an acute bend, an adjacent path and a diagonal corner are protected',()=>{
  const r=track([[5,60],[60,60],[24,80]]);
  const other=track([[121,121],[125,210]],{_home:'1,1',s:'grass'});
  const path=track([[25,18],[110,18]],{t:'path',w:1.5});
  const w=world([['0,0',cell([r,path])],['1,1',cell([other])]]);
  const plan=treeRoads(w.city,0,0);
  function blocked(x,z) {
    const t=mappedTree(site(x,z,2));
    return inTreeRoad(plan,t,treeSpec(t,0,{}),terrain,terrain);
  }
  for(const [x,z] of [[4,60],[65,59],[24,81],[119.7,119.7],[70,18]]) assert.ok(blocked(x,z),[x,z].join());
  assert.equal(blocked(72,59),false);
  assert.equal(blocked(25,27),false);
});

test('a late track removes already decoded trunks and trims a stale worker result before use',()=>{
  const key='0,0', own=cell(), w=world([[key,own]]);
  own.trees=[site(119,31,1),site(108,31,2)];
  const groups=[1,2].map(()=>buildChunkMeshes(w.city,0,0,w.mats));
  mount(w,groups[0]);
  const flight={key};
  w._inflight.set(key,flight);
  assert.ok(w.trunks.near(119,31,.1,undefined,[]));
  w.city.chunkIndex.set('1,0',cell([track([[120.1,5],[120.1,118]],{_home:'1,0'})]));
  w._recheckTreeBorders(new Set(['1,0']));
  assert.ok(flight.stale&&flight.checkTreeRoads&&w.treeCuts);
  for(const g of groups) {
    if(g===groups[1])mount(w,g,key,flight.checkTreeRoads);
    assert.equal(g.getObjectByName('trees-far').count,1);
    assert.equal(w.trunks.collide({x:119,z:31},.65),false);
    assert.equal(w.trunks.near(108,31,.1,undefined,[]),1);
    release(g);
  }
});

test('both horizon spacings and seasonal understory stay clear along a seam',t=>{
  const r=track([[120.2,-50],[120.2,520]],{_home:'1,0'});
  const w=world([['0,0',cell()],...[0,1,2,3].map(i=>['1,'+i,cell([r])])]);
  w.canopy={heightAt:()=>14};
  const bare=climate.bare;
  t.after(()=>{climate.bare=bare});
  for (const step of [16,20]) {
    const items=collect(distant(w,0,0,480,false,step));
    assert.ok(items.length>100);
    for(let i=0;i<items.length;i+=10) assert.ok(Math.abs(items[i]-120.2)>items[i+4]+1.5);
    for (climate.bare of [false,true]) {
      const {shrubs}=collect(understory(w,0,0,120,false,step===20));
      assert.ok(shrubs.length>0);
      for(let i=0;i<shrubs.length;i+=10)assert.ok(120.2-shrubs[i]>1.5+shrubs[i+4]);
    }
  }
});

test('ground, tyre and snow samples agree across both ruts, caps and a chunk boundary',()=>{
  const r=track([[5,60],[116,60]],{_len:111});
  const w=world([['0,0',cell([r])]]);
  w.mats.terrain=terrain;
  const g=buildChunkMeshes(w.city,0,0,w.mats);
  mount(w,g);
  const contact=new GroundContact(), out={}, state={};
  contact.prepare(w,43,60,1);
  for(const z of [60,59.23,60.77,59.7,61.42]) {
    const y=w.surfaceY(43,z,200,state).y;
    assert.ok(contact.read(out,w,{y},43,z));
    assert.equal(out.id,SURF.dirt);
    assert.ok(trackedLayer(out.v));
    assert.ok(Math.abs(y-out.y)<.002,[y,out.y].join());
    assert.ok(state.loose>0 && state.loose<1);
    const depth=snowCover(1,43,z,out);
    if(Math.abs(z-60)===0) assert.ok(depth>.9);
    if(Math.abs(z-60)>.75 && Math.abs(z-60)<.8) assert.ok(depth<.83);
  }
  assert.ok(w.surfaceY(43,60).y-w.surfaceY(43,59.23).y>.02);
  contact.prepare(w,5,60,1);
  assert.ok(contact.read(out,w,{y:200.16},4.51,60));
  assert.ok(trackedLayer(out.v));
  w.surfaceY(65,36,undefined,state);
  assert.equal(state.loose,0);
  release(g);
  const next=cell([track([[120.1,0],[120.1,120]],{_home:'1,0',_len:120,s:'asphalt'})]);
  w.city.chunkIndex.set('1,0',next);
  assert.equal(w.surfaceY(119.33,85,200,state).road,true);
  assert.equal(state.loose,0);
  assert.equal(w.surfaceY(117,85,200,state).road,false);
});

test('one walking line, twin wheel tracks, distinct finishes and no change to sealed streets or bridges',()=>{
  assert.equal(trackFinish(track([],{t:'path',w:1.5}),.8).gauge,0);
  for(const [s,k] of [['grass',1],[undefined,2],['gravel',3],['asphalt',4]]) {
    const f=trackFinish(track([],{s}),1.5);
    assert.equal(f.kind,k);
    assert.ok(trackedLayer(f.v));
    assert.equal(f.gauge,.77);
  }
  for(const more of [{t:'residential',d:1},{t:'steps'},{br:1},{s:'concrete'},{s:'paving'}])
    assert.equal(trackFinish(track([],more),1.5),null);
  for(const v of [-5,-3,-2,-.5,0,.7])assert.equal(trackedLayer(v),false);
});

test('grass islands are rooted between wheel lines, never on a crossing, a hard track or a rut',async()=>{
  const { GrassMask }=await import('../js/grassmask.js');
  const r=track([[5,60],[116,60]],{_len:111,s:'grass'});
  const road=track([[54,5],[54,115]],{_len:110,s:'asphalt'});
  const w=world([['0,0',cell([r,road])]]);
  const mask=new GrassMask(w.city,null,terrain);
  mask.request('0,0');
  mask.step(Infinity);
  const edge={};
  let cover=0;
  for(let x=10;x<110;x++) {
    for(const z of [59.24,60.76])assert.equal(mask.heightAt(x,z,false,edge),0);
    if(mask.heightAt(x,60,false,edge)>0) {
      assert.ok(Math.abs(x-54)>1.5);
      assert.ok(Math.abs(edge.floor-200.16)<.001);
      cover++;
    }
    assert.equal(mask.heightAt(54,x,false,edge),0);
  }
  assert.ok(cover>20);
});

test('rain collects in ruts, not in the middle or on steep verges',async()=>{
  const {filmDepth}=await import('../js/puddles.js');
  const v=trackFinish(track([]),1.5).v;
  const depth=(u,up=1)=>filmDepth(.68,{x:43,z:60,id:SURF.dirt,u,v,up},1,0);
  assert.ok(depth(.77)>.28);
  assert.ok(depth(0)<.1);
  assert.equal(depth(.77,.85),0);
});

test('the last metres of a track reach the asphalt without drawing ruts across it',()=>{
  const trail=track([[5,60],[55,60]],{_len:50});
  const main=track([[55,12],[55,106]],{t:'unclassified',s:'asphalt',d:1,w:6,_id:76,_len:94});
  const w=world([['0,0',cell([trail,main])]]);
  w.mats.terrain=terrain;
  const g=buildChunkMeshes(w.city,0,0,w.mats);
  mount(w,g);
  const contact=new GroundContact(),out={};
  contact.prepare(w,52,60,1);
  for (const x of [49,50.4,51.9,52.2,54.2,55]) {
    const y=w.surfaceY(x,60).y;
    assert.ok(contact.read(out,w,{y},x,60));
    assert.equal(trackedLayer(out.v),x<52);
    assert.equal(out.id,x<52 ? SURF.dirt : SURF.asphalt);
  }
  release(g);
});

test('the outside wheel can cross a cell edge without hitting grass on an unloaded verge',async()=>{
  const { GrassMask }=await import('../js/grassmask.js');
  const west=cell(),east=cell([track([[120.14,0],[120.14,120]],{_home:'1,0',s:'gravel',_len:120})]);
  const w=world([['0,0',west],['1,0',east]]);
  const mask=new GrassMask(w.city,null,terrain);
  mask._build('0,0');
  for(let z=6;z<110;z++) {
    assert.equal(mask.heightAt(119.37,z,false,{}),0);
    assert.ok(mask.heightAt(118.4,z,false,{})>0);
  }
  assert.equal(west.roads.length,0);
});

test('a gravel service lane keeps its road grade, a kerbed street keeps its own surface',()=>{
  const r=track([[5,60],[116,60]],{_len:111,t:'service',d:1,w:4,s:'gravel'});
  const w=world([['0,0',cell([r])]]);
  const state={};
  const middle=w.surfaceY(43,60,200,state).y;
  const rut=w.surfaceY(43,60.77,200,state).y;
  assert.ok(Math.abs(middle-rut-.017)<.0001);
  assert.equal(state.loose,.37);
  assert.equal(trackFinish({...r,_vg:{u:[1]}},2),null);
});
