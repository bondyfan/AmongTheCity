import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { joinRings, planPlot } from '../scripts/survey-orchards.mjs';
import { site, stock, inside } from '../js/orchards/layout.js';
import { OrchardSurvey } from '../js/orchards/stream.js';
import { TREE_TAXA } from '../js/tiledata.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { buildChunkMeshes,makeMaterials,clipRingToRect }=await import('../js/meshes.js');
const { plantOrchards,crownKey }=await import('../js/orchards/plant.js');
const { phase,colourCrown,OrchardLayer }=await import('../js/orchards/layer.js');
const { Terrain }=await import('../js/terrain.js');
const { chunkSpec }=await import('../js/chunkspec.js');
const { makeWorkerState,buildChunkPayload }=await import('../js/meshworker.js');
const { decode }=await import('../js/geomcodec.js');
const { TreeSolids,crownFold }=await import('../js/treesolid.js');
const { farCrownExtent,tagSpecies,tagVariant }=await import('../js/treeshapes.js');
const { nearModel }=await import('../js/treemodels.js');
const { ultraModel }=await import('../js/tree-ultra.js');
const { taxonClass }=await import('../js/treeshapes.js');
const { bearingWood }=await import('../js/orchards/models.js');
const { climate }=await import('../js/climate.js');

const park=JSON.parse(gunzipSync(readFileSync('public/data/regions/cz/orchards/0_0.bin')));
const east=park['0,0'].find(p=>p.plan.id==='w517723759');
const cellId='37,38';
const local=({plan,rings,cells})=>({plan,rings,runs:cells[cellId]});
const rect=(x,z,w,h=w)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const tick=()=>new Promise(r=>setImmediate(r));

test('all orchard packs respect their boundaries, holes, cell ownership and row order',()=>{
  const dir='public/data/regions/cz/orchards/';
  const {tiles,tile,chunk,stats}=JSON.parse(readFileSync(dir+'index.json'));
  const visited=[],ids=new Set();
  let count=0;
  for(const name of readdirSync(dir).filter(n=>n.endsWith('.bin'))) {
    const pack=JSON.parse(gunzipSync(readFileSync(dir+name)));
    for(const [key,plots] of Object.entries(pack)) {
      visited.push(key);
      const [tx,tz]=key.split(',').map(Number);
      assert.equal(name,Math.floor(tx/2)+'_'+Math.floor(tz/2)+'.bin');
      const unique=new Set();
      for(const {plan,rings,cells} of plots) {
        ids.add(plan.id);
        const part=[plan.id,plan.x,plan.z].join(':');
        assert(!unique.has(part));unique.add(part);
        for(const [cell,runs] of Object.entries(cells)) {
          const [cx,cz]=cell.split(',').map(Number);
          for(let n=0;n<runs.length;n+=3) {
            const row=runs[n],lo=runs[n+1],hi=runs[n+2];
            if(!(lo<hi && (!n || row>runs[n-3] || row===runs[n-3] && lo>=runs[n-1])))assert.fail(part);
            for(let i=lo;i<hi;i++) {
              const {x,z}=site(plan,row,i);
              if(Math.floor(x/chunk)!==cx || Math.floor(z/chunk)!==cz ||
                Math.floor(x/tile)!==tx || Math.floor(z/tile)!==tz ||
                !inside(rings,x,z,plan.old?2.45:1.9))assert.fail(part+' '+row+','+i);
              count++;
            }
          }
        }
      }
    }
  }
  assert.deepEqual(visited.sort(),tiles);
  assert.equal(ids.size,stats.areas);
  assert.equal(count,stats.sites);
});

test('multipolygon parts join by node ID, holes and headlands reject trunks',()=>{
  assert.equal(joinRings([[1,2],[4,2],[4,1]]).length,1);
  assert.equal(joinRings([[1,2],[2,3]]),null);
  const rings=[rect(-18,-12,60),rect(-4,-6,9),rect(-2,-2,2)];
  assert.equal(inside(rings,-1,-1),true);
  assert.equal(inside(rings,1,1),false);
  assert.equal(inside(rings,5.5,1,1),false);
  assert.equal(inside(rings,6.1,1,1),true);
  assert.equal(inside(rings,42.4,10,-1.7),true);
});

test('direction follows the long edge or an explicit bearing, hops are never apples',()=>{
  const area=rect(30,40,120,45);
  const plot=t=>planPlot('w124',t,area)?.plan;
  assert.equal(plot({trees:'hop_plants'}),undefined);
  assert.equal(plot({species:'Humulus lupulus L.'}),undefined);
  assert.deepEqual(plot({trees:'apple_trees;cherry_trees',produce:'plum'}).kinds,[0,2,3]);
  assert.deepEqual(plot({genus:'Pyrus'}).kinds,[1]);
  assert.ok(Math.abs(plot({}).s)<.01);
  assert.ok(Math.abs(plot({'row:direction':'0'}).s)>.99);
  const p=plot({orchard:'meadow_orchard'});
  assert.equal(p.old,true);
  assert.deepEqual(stock(p,7,5),stock(p,7,5));
});

test('all eight crops pick a matching deciduous genus with valid flowering and fruit geometry',()=>{
  const genera=['malus','pyrus','prunus','prunus','prunus','prunus','juglans','castanea'];
  for(const [kind,genus] of genera.entries()) {
    const t=stock({...east.plan,kinds:[kind]},2,1);
    assert.equal(TREE_TAXA[t.tx].id,genus);
    const model=ultraModel(taxonClass(t.tx),0);
    for(const bloom of [true,false]){
      const g=bearingWood(model,kind,bloom,true);
      assert(g.index.count>1000);
      assert(g.attributes.normal.array.every(Number.isFinite));
      assert(g.index.array.every(v=>v<g.attributes.position.count));
      g.dispose();
    }
    model.dispose();
  }
});

test('real Ostřešany sites are in the OSM polygon, owned exactly once across z=4800',()=>{
  const plots=Object.values(park).flat().filter(p=>p.plan.id==='w299541105');
  assert.equal(plots.length,2);
  const set=new Set();
  for(const {plan,rings,cells} of plots)for(const [id,runs] of Object.entries(cells)) {
    assert.deepEqual(plan,plots[0].plan);
    for(let n=0;n<runs.length;n+=3)for(let i=runs[n+1];i<runs[n+2];i++) {
      const row=runs[n],k=row+','+i;
      assert(!set.has(k));set.add(k);
      const {x,z}=site(plan,row,i);
      assert(inside(rings,x,z,1.9));
      assert.equal(id,Math.floor(x/120)+','+Math.floor(z/120));
    }
  }
  assert(set.size>300);
});

test('tile evictions cancel pending work, share downloads and drop exactly their cells',async()=>{
  const city={tile:4800,gridDir:'cz/',manifestTiles:[],chunkIndex:new Map(),
    onTileLoaded(f){this.enter=f},onTileUnloaded(f){this.leave=f}};
  for(const plots of Object.values(park))for(const p of plots)
    for(const k in p.cells)city.chunkIndex.set(k,{});
  let finish,requests=0,refreshes=0;
  const survey=new OrchardSurvey({city,_requeueCells(keys){refreshes++;assert([...keys].length)}},async url=>{
    if(url.endsWith('.json'))return {version:1,tile:4800,chunk:120,tiles:Object.keys(park)};
    requests++;
    return new Promise(r=>{finish=r});
  });
  const a={tx:0,tz:0},b={tx:0,tz:1};
  city.enter(a);await tick();const stale=finish;
  city.leave(a);city.enter(a);city.enter(b);city.enter(b);
  stale(park);await tick();assert.equal(city.chunkIndex.get(cellId).orchards,undefined);
  survey.resume();
  finish(park);await tick();
  assert.equal(refreshes,2);
  assert.equal(requests,2);
  assert.equal(city.chunkIndex.get(cellId).orchards.length,1);
  city.leave(a);
  assert.equal(city.chunkIndex.get(cellId).orchards,undefined);
  assert.equal(survey.packs.size,1);
  assert(survey.owners.get('0,1').cells.size>0);
  survey.dispose();
  assert.equal(survey.packs.size,0);
  assert(![...city.chunkIndex.values()].some(c=>c.orchards));
});

function blank() {
  return {orchards:[local(east)],roads:[],water:[],green:[],buildings:[],trees:[],paved:[],pools:[],
    rails:[],barriers:[],power:[],signs:[],furniture:[],calming:[],crossings:[],brooks:[],venues:[]};
}

test('road, rail, water, forest, building and hand-planted exclusions survive scatter',()=>{
  const cell=blank(),out=[];
  const run=()=>{for(const _ of plantOrchards(cell,4440,4560,out,1,clipRingToRect)){}};
  const known={x:4477.4,z:4573.2,wild:true};
  out.push(known,{x:4501,z:4620,wild:true});
  cell.water.push({o:rect(4440,4560,14,120)});
  cell.green.push({o:rect(4454,4560,14,120),t:'wood'});
  cell.buildings.push({o:rect(4484,4560,16,120)});
  cell.roads.push({p:[[4505,4560],[4505,4680]],w:8});
  cell.rails.push({p:[[4520,4560],[4520,4680]],w:7});
  run();
  assert.equal(out[0],known);
  assert(out.length>90);
  for(const {x,z,fruit} of out.slice(1)) {
    assert.equal(fruit,0);
    assert(x>4468 && (x<4484||x>4509) && Math.abs(x-4520)>3.5);
    assert(Math.hypot(x-known.x,z-known.z)>=4);
  }
});

function chunk() {
  const mats=makeMaterials(), terrain=new Terrain(4800,20);
  const g=new Int16Array(terrain.n*terrain.n);
  for(let i=0;i<g.length;i++)g[i]=2110+Math.round((i%terrain.n)*3);
  terrain.grids.set('0,0',g);terrain._loads=1;mats.terrain=terrain;
  const city={chunkIndex:new Map([[cellId,blank()]]),waterways:[],pois:[]};
  const {spec}=chunkSpec({city,mats,terrain},37,38,'full',null);
  const result=buildChunkPayload(makeWorkerState(),structuredClone(spec));
  const group=decode(result.payload,mats);
  const direct=buildChunkMeshes(city,37,38,mats);
  const crown=group.getObjectByName('trees-far');
  const fold=crownFold(crown.geometry.attributes.position,farCrownExtent());
  return {group,crown,fold,direct,terrain};
}

test('worker and main-thread grove match, stems collide at the sampled elevation only',()=>{
  const {group,crown,fold,direct,terrain}=chunk();
  const raw=direct.getObjectByName('trees-far');
  assert(crown.count>300);
  assert.equal(raw.count,crown.count);
  assert.deepEqual(crown.userData.orchard,raw.userData.orchard);
  const {x:gx,y:gy,z:gz}=group.position;
  const src={a:crown.instanceMatrix.array,col:crown.instanceColor.array,n:crown.count,gx,gy,gz,fold};
  const solids=new TreeSolids();
  solids.register(cellId,src);
  let count=0;
  solids.visitTrees(gx,gz,100,(x,z,r,y)=>{
    count++;
    assert(Math.abs(y-terrain.heightAt(x,z))<.035);
    assert(solids.collide({x,z},.28,y));
    assert(!solids.collide({x,z},.28,y+20));
  });
  assert.equal(count,crown.count);
  solids.unregister(cellId);
  assert.equal(solids.near(gx,gz,100,undefined,[]),0);
});

test('bloom preserves the worker colour tags, seasonal fruit and bare wood switch in place',()=>{
  assert.equal(phase(0,105,false),1);
  assert.equal(phase(2,194,false),2);
  assert.equal(phase(2,235,false),0);
  assert.equal(phase(0,235,false),2);
  assert.equal(phase(0,194,true),0);
  const {group,crown,fold}=chunk(),pos=group.position,base=crown.instanceColor.array.slice();
  const data=crown.instanceMatrix.array;
  colourCrown(crown,pos,[1]);
  assert.notDeepEqual(crown.instanceColor.array,base);
  const pools=new Map();
  for(let i=0;i<crown.count;i++) {
    const j=i*3,c=crown.instanceColor.array;
    const sp=tagSpecies(base[j],base[j+2]),v=tagVariant(base[j+1]);
    assert.equal(tagSpecies(c[j],c[j+2]),sp);assert.equal(tagVariant(c[j+1]),v);
    assert(Object.hasOwn(crown.userData.orchard,crownKey(pos.x+data[i*16+12],pos.z+data[i*16+14])));
    if(!pools.has(sp*2+v))pools.set(sp*2+v,{geometry:nearModel(sp,v)});
  }
  colourCrown(crown,pos,[0]);assert.deepEqual(crown.instanceColor.array,base);
  const scene=new T.Scene(),built=new Map([[cellId,group]]),old={...climate};
  const layer=new OrchardLayer(scene,{built,mats:{trees:true}});
  const trees={info:new WeakMap([[group,{crown,fold}]]),gpu:true,pools,radius:96,rNow:62};
  layer.grass=true;
  try {
    for(const day of [105,196,10]){
      Object.assign(climate,{cropDay:day,bare:day===10});
      layer.update(trees,{position:pos},true);
      assert.equal(layer.count>0,day!==10);
      if(day!==10) {
        assert(layer.batches.size<=3);
        assert(layer.batches.get(-1)?.count>0);
        const wood=scene.getObjectByName('orchard-bearing-wood');
        assert(wood.count>0 && wood.geometry.index.count>1000);
        assert(wood.geometry.attributes.position.array.every(Number.isFinite));
        layer.grass=false;layer.update(trees,{position:pos},true);
        assert(!layer.batches.get(-1)?.visible);
        assert(wood.count>0);
        layer.grass=true;
      }
    }
    layer.dispose();assert.equal(scene.children.length,0);
  } finally {Object.assign(climate,old);delete climate.cropDay}
});
