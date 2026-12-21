import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { treeRoads, inTreeRoad, treeTop, vergeTree } = await import('../js/tree-roads.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { chunkSpec, applySpec, withJunctions } = await import('../js/chunkspec.js');
const { CityWorld } = await import('../js/city.js');
const { TreeSolids } = await import('../js/treesolid.js');
const { SP, SPECIES, treeSpec, mappedTree } = await import('../js/treeshapes.js');
const { nearModel, avenueLinden, shrubModel } = await import('../js/treemodels.js');
const { climate } = await import('../js/climate.js');
const { distant } = await import('../js/woodland.js');
const { Landscape } = await import('../js/landscape.js');
const { readMap } = await import('../js/mapcodec.js');
const { JUNCTIONS } = await import('../js/geo.js');

const cell = (roads = []) => ({ roads, rails: [], buildings: [], water: [], green: [], paved: [],
  trees: [], signs: [], crossings: [], furniture: [], barriers: [], power: [], calming: [] });
const cityOf = (...cells) => ({ chunkIndex: new Map(cells), tile:4800, pois:[], waterways:[] });
const road = (p, more) => ({ p, w:8, d:1, t:'tertiary', _id:1, ...more });
const terrain = heightAt => ({heightAt, ready:()=>true});
const materials = () => Object.assign(makeMaterials(), { trees:true, facades:false, lamps:false, hidden:new Set() });
const dispose = group => group.traverse(o=>o.geometry?.dispose());
function registerGroup(trunks, mats, key, group) {
  CityWorld.prototype._registerTrees.call({trunks,mats},key,group);
}

test('Němčice: actual floodplain polygon, bridge and trunk, including collision replacement', async () => {
  const url = new URL('../public/data/regions/cz/tiles/0_-2.atc', import.meta.url);
  const tile = await readMap(new Response(readFileSync(url)),url.href);
  const wood = tile.green.find(g=>g.t==='wood' && g.o[0][0]===3670.6 && g.o[0][1]===-6974.1);
  const span = tile.roads.find(r=>r.br && r.p[0][0]===3658.3 && r.p[0][1]===-7099.1);
  assert.ok(wood && span);
  // Stable feature seed in the streamed Czech tile. The deck is homed on
  // the opposite bank, so this chunk gets the centreline but no road mesh.
  const key = '30,-59', own = cell(), city = cityOf([key,own]);
  own.green.push({...wood, _id:112201825});
  const trunks = new TreeSolids(), mats = materials();
  const build = () => {
    const group = buildChunkMeshes(city,30,-59,mats);
    registerGroup(trunks,mats,key,group);
    dispose(group);
  };
  build();
  const contact = () => trunks.near(3610.809,-7007.148,.15,1,[]);
  assert.equal(contact(),1);
  own.roads.push({...span,_id:2,_home:'30,-60',w:8.5});
  build();
  assert.equal(contact(),0);
  assert.equal(trunks.collide({x:3610.809,z:-7007.148},1,1),false);
  for (const [x,z] of [[3601.498,-7004.916],[3614.742,-7004.699]])
    assert.equal(trunks.near(x,z,.15,1,[]),1,'neighbouring riverside tree');
});

test('both builders remove a mapped trunk across the seam and keep the open verge', () => {
  const key = '0,0', own = cell(), adjacent = cell([road([[121,0],[121,120]],{_home:'1,0'})]);
  own.trees = [119,116,100].map((x,i)=>({p:[[x,51,1,6]],_id:i+2,_home:key}));
  const city = cityOf([key,own],['1,0',adjacent]), mats = materials();
  const {spec} = chunkSpec({city,mats},0,0,'full',null);
  const posted = applySpec(structuredClone(spec), {});
  const here = buildChunkMeshes(city,0,0,mats);
  const there = withJunctions(posted.junctions,posted.clusters,
    ()=>buildChunkMeshes(posted.city,0,0,posted.mats));
  const crowns = group=>group.getObjectByName('trees-far');
  assert.equal(crowns(here).count,2);
  assert.deepEqual(crowns(here).instanceMatrix.array,crowns(there).instanceMatrix.array);
  const trunks = new TreeSolids();
  registerGroup(trunks,mats,key,here);
  assert.equal(trunks.near(119,51,1,0,[]),0);
  assert.equal(trunks.near(116,51,.1,0,[]),1);
  dispose(here);dispose(there);
  own.trees.length = 1;
  const empty = buildChunkMeshes(city,0,0,mats);
  registerGroup(trunks,mats,key,empty);
  assert.equal(trunks.recs.has(key),false);
  dispose(empty);
});

test('a short tree fits below a high span, a taller crown and a trunk on the approach do not', () => {
  const span = road([[10,60],[110,60]],{br:1,_len:100});
  const approach = road([[0,60],[10,60]]);
  const plan = treeRoads(cityOf(['0,0',cell([span,approach])]),0,0);
  const ground = terrain(x=>x<=10 || x>=110 ? 11 : 0);
  function blocked(x,z,h) {
    const t = mappedTree({p:[[x,z,1,h]],_id:12});
    return inTreeRoad(plan,t,treeSpec(t,0,{}),ground,ground);
  }
  assert.equal(blocked(60,60,4),false);
  assert.equal(blocked(60,60,14),true);
  assert.equal(blocked(60,65,14),true);
  assert.equal(blocked(60,82,14),false);
  assert.equal(blocked(10,60,4),true);
  assert.equal(blocked(4,60,4),true);
  assert.equal(blocked(4,66,14),false);
});

test('a tree left under a high deck remains solid only down on the bank', () => {
  const key='0,0', span=road([[10,60],[110,60]],{br:1,_len:100,_home:'1,0'});
  const own=cell([span]), city=cityOf([key,own]), trunks=new TreeSolids();
  own.trees = [4,14].map((h,i)=>({p:[[50+20*i,60,1,h]],_id:i+2,_home:key}));
  const mats=Object.assign(materials(),{terrain:terrain(x=>x<=10 || x>=110 ? 11 : 0)});
  const group=buildChunkMeshes(city,0,0,mats);
  registerGroup(trunks,mats,key,group);
  assert.equal(group.getObjectByName('trees-far').count,1);
  assert.equal(trunks.near(50,60,.2,0,[]),1);
  assert.equal(trunks.near(50,60,.2,11,[]),0);
  assert.equal(trunks.near(70,60,.2,undefined,[]),0);
  dispose(group);
});

test('tip bounds cover the actual near models and the detailed avenue in every season', () => {
  const saved = climate.bare;
  try {
    for (const bare of [false,true]) {
      climate.bare = bare;
      for (let sp=0;sp<SPECIES.length;sp++) for (const v of [0,1]) {
        const models = [sp===SP.SHRUB ? shrubModel(v) : nearModel(sp,v)];
        if (!bare && ![SP.PALM,SP.SPRUCE,SP.PINE,SP.POPLAR,SP.SHRUB].includes(sp))
          models.push(avenueLinden(v,sp));
        for (const model of models) {
          model.computeBoundingBox();
          assert.ok(model.boundingBox.max.y*10 <= treeTop({sp,cy:0,ry:10,rx:4,lean:0}),SPECIES[sp].name);
          model.dispose();
        }
      }
    }
  } finally { climate.bare=saved; }
});

test('late roads dirty built neighbours, diagonal builds in flight and cached or partially built horizon patches', () => {
  const pending = { stale:false }, key='1,1', cells=new Set([key]);
  const city=cityOf([key,cell([road([[120,120],[140,150]])])]);
  const w = Object.assign(Object.create(CityWorld.prototype), {
    city,trunks:{recs:new Map([['0,1',{}], ['4,4',{}]])},mats:{trees:true},
    built:new Map([['0,1',{}],['4,4',{}]]),_inflight:new Map([['0,0',pending]]),
    viewChunks:8,shellChunks:1,farChunks:1,
  });
  w._recheckTreeBorders(cells);
  assert.deepEqual([...w._stale],['0,1']);
  assert.ok(pending.stale);
  const patch = (x,key)=>({x,z:0,key,far:true,size:480,meshes:[]});
  const layer=Object.assign(Object.create(Landscape.prototype), {
    job:patch(0,'job'), iter:{}, patches:new Map([['a',patch(0,'a')],['b',patch(960,'b')]]),
  });
  layer.roadsArrived(cells);
  assert.deepEqual([...layer.patches.keys()],['b']);
  assert.equal(layer.job,null);
  assert.equal(layer.iter,null);
});

test('canopy across a chunk edge and both distant spacings respect the same width', () => {
  const key='0,0', own=cell(), other=cell([road([[121,-30],[121,160]],{w:22})]);
  const city=cityOf([key,own],['1,0',other]), canopy=terrain(()=>14);
  const mats=Object.assign(materials(),{canopy});
  const group=buildChunkMeshes(city,0,0,mats);
  const trunks=new TreeSolids(), a=[];
  registerGroup(trunks,mats,key,group);
  assert.ok(trunks.near(60,60,100,undefined,a)>10);
  for(let i=0;i<a.length;i+=3)assert.ok(a[i]+a[i+2]<110);
  dispose(group);
  for(const step of [16,20]){
    const gen=distant({city,terrain:terrain(()=>10),canopy},0,0,480,false,step);
    let r;do r=gen.next();while(!r.done);
    assert.ok(r.value.length>100);
    for(let i=0;i<r.value.length;i+=10)
      if(r.value[i+2]<150)assert.ok(Math.abs(r.value[i]-121)>11);
  }
});

test('a late road removes the old visual and decoded solid before the worker replacement arrives', () => {
  const key='0,0', own=cell(), city=cityOf([key,own]), mats=materials();
  own.trees = [119,112].map((x,i)=>({p:[[x,31,1,6]],_id:i+2,_home:key}));
  const group=buildChunkMeshes(city,0,0,mats), pending=buildChunkMeshes(city,0,0,mats);
  const flight={key}, w=Object.assign(Object.create(CityWorld.prototype),{
    city,mats,trunks:new TreeSolids(),built:new Map([[key,group]]),_inflight:new Map([[key,flight]]),
  });
  w._registerTrees(key,group);
  assert.equal(w.trunksNear(119,31,.1,0,[]),1);
  city.chunkIndex.set('1,0',cell([road([[121,0],[121,120]])]));
  w._recheckTreeBorders(new Set(['1,0']));
  assert.ok(flight.stale && flight.checkTreeRoads);
  assert.equal(group.getObjectByName('trees-far').count,1);
  assert.equal(w.trunksNear(119,31,.1,0,[]),0);
  assert.equal(w.trunksNear(112,31,.1,0,[]),1);
  w._registerTrees(key,pending,flight.checkTreeRoads);
  assert.equal(pending.getObjectByName('trees-far').count,1);
  assert.equal(w.trunksNear(119,31,.1,0,[]),0);
  assert.equal(w.trunksNear(112,31,.1,0,[]),1);
  dispose(group);dispose(pending);
});

test('the outside miter of a tight bend is paved beyond the round segment tips', () => {
  const r = road([[10,60],[60,60],[60,110]]);
  const plan = treeRoads(cityOf(['0,0',cell([r])]),0,0);
  const s = treeSpec(mappedTree({p:[[63.7,56.3,1,6]],_id:12}),0,{});
  assert.ok(inTreeRoad(plan,{x:63.7,z:56.3},s));
  assert.equal(inTreeRoad(plan,{x:65,z:55},s),false);
  assert.equal(inTreeRoad(plan,{x:65,z:80},s),false);
});

test('a kerbed residential street can keep a surveyed avenue without moving trees into a bay or junction', () => {
  const vg={ds:100,n:2,w:[[20,20],[20,20]],t:[[2,2],[2,2]],d:[[0,0],[0,0]],u:[1,1]};
  const r=road([[10,60],[110,60]],{t:'residential',_vg:vg,_bays:[50,1],_len:100});
  const city=cityOf(['0,0',cell([r])]);
  JUNCTIONS.set('0,0',[{x:100,z:65,pad:9,_hullRing:[[95,60],[105,60],[105,70],[95,70]]}]);
  try {
    const plan=treeRoads(city,0,0);
    const t=mappedTree({p:[[32,63,1,6]],_id:12});
    const s=treeSpec(t,0,{});
    assert.ok(inTreeRoad(plan,t,s));
    assert.deepEqual(vergeTree(plan,t),{...t,x:32,z:64.8,fitted:undefined});
    assert.equal(vergeTree(plan,{...t,z:60}),null);
    assert.equal(vergeTree(plan,{...t,x:60,z:57}),null);
    assert.ok(inTreeRoad(plan,{x:60,z:54},s));
    assert.equal(inTreeRoad(plan,{x:60,z:66},s),false);
    assert.ok(inTreeRoad(plan,{x:100,z:68},s));
    assert.ok(inTreeRoad(plan,{x:100,z:70.1},s));
    assert.equal(inTreeRoad(plan,{x:100,z:71},s),false);
  } finally { JUNCTIONS.delete('0,0'); }
});
