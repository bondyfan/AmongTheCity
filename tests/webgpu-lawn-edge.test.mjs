import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { orthoQuad }=await import('../js/ortho.js');
const { SURF }=await import('../js/surfaces.js');
const { slabLevel }=await import('../js/footslab.js');
const { roadCorr, groundUnder }=await import('../js/batter.js');
const { KERB_W, vergeLift, computeVerge }=await import('../js/streets.js');
const { LAYER_Y }=await import('../js/config.js');
const { sealedGrid, SEAL_RES }=await import('../js/sealed.js');
const { shader }=await import('../js/webgpu/shaders.js');

// Zdiměřická, tile -19_0. The grass boundary and the path are not
// parallel. A 2 m grid can add wedges of inferred slabs along the path.
function estate(photo) {
  const key='-743,8';
  const roads=[
    [[-89144.2,1005.8],[-89051.3,989.7]],
    [[-89122.6,1002.2],[-89124.8,989.3]],
    [[-89104.8,999.1],[-89106.8,987.2]],
    [[-89087.5,996.1],[-89089.4,984.2]],
  ].map((p,i)=>({_home:key,_id:i+1,t:'footway',s:'asphalt',d:0,w:1.8,p}));
  const green=[{_home:key,_id:5,t:'grass',o:[
    [-89158.3,975.9],[-89059.1,959.5],[-89053.3,987.8],[-89143.3,1004.6],[-89154.2,994.1]
  ]}];
  const paved=[{_home:key,_id:6,t:'parking',s:'asphalt',o:[
    [-89125.8,1017],[-89127,1009.7],[-89124.3,1003.7],[-89062.8,993.3],[-89058.9,998.2],[-89057.9,1004.9]
  ]}];
  const cell={roads,green,paved,rails:[],trees:[],buildings:[],water:[]};
  const city={chunkIndex:new Map([[key,cell]]),tile:4800,pois:[],waterways:[]};
  const mats=makeMaterials();
  mats.trees=mats.facades=false;
  mats.terrain={heightAt:()=>310,ready:()=>true,res:20,tile:4800};
  mats.ortho=photo ? {orthoGroundMesh:(x,z)=>
    orthoQuad(x,z,{lx:1,lz:0,S:4},mats.terrain,new T.MeshLambertMaterial())} : null;
  const group=buildChunkMeshes(city,-743,8,mats,'full');
  group.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  return (x,z)=>{
    ray.ray.origin.set(x,320,z);
    const h=ray.intersectObject(group,true)[0];
    assert.ok(h,'missing ground');
    return h.object.geometry.attributes.surf?.getX(h.face.a);
  };
}

for (const photo of [true,false]) test('estate path meets the lawn without a sawtooth apron, ortho='+photo,()=>{
  const at=estate(photo);
  for (let x=-89135;x<=-89077;x+=.5) {
    if ([-89123,-89105,-89088].some(u=>Math.abs(x-u)<2)) continue;
    const z=989.7-(x+89051.3)*16.1/92.9;
    assert.equal(at(x,z),SURF.asphalt,'missing footway at '+x);
    assert.equal(at(x,z-.8),SURF.asphalt,'narrowed footway at '+x);
    for (const d of [1.1,1.5,2.1,3.2]) {
      const surface=at(x,z-d);
      assert.ok(surface===undefined || surface===SURF.grass,'unexpected surface '+surface+' at '+[x,z-d]);
    }
  }
  assert.equal(at(-89088.45,990.15),SURF.asphalt,'entrance path');
  assert.equal(at(-89096,1003),SURF.asphalt,'parking lot');
});

test('a surveyed asphalt parking strip replaces the inferred lawn except at islands and holes',()=>{
  const key='0,0';
  const roads=[
    {_home:key,_id:1,t:'residential',d:1,w:8,p:[[2,60],[118,60]],_len:116},
    {_home:key,_id:2,t:'footway',s:'asphalt',d:0,w:1.8,p:[[2,69],[118,69]],_len:116},
  ];
  const rect=(a,b,z=64)=>[[a,z],[b,z],[b,z+5],[a,z+5]];
  const lot={_home:key,_id:3,t:'parking',s:'asphalt',o:rect(10,92),i:[rect(53,66)]};
  const green=[{_home:key,_id:4,t:'grass',o:rect(30,42)}];
  const cell={roads,green,paved:[lot],rails:[],trees:[],buildings:[{o:rect(14,104,75)}],water:[],crossings:[]};
  const city={chunkIndex:new Map([[key,cell]]),tile:4800,pois:[],waterways:[]};
  lot.s='gravel';
  assert.equal(computeVerge(city,roads[0]).parking,undefined);
  lot.s='asphalt';
  const vg=computeVerge(city,roads[0]);
  assert.ok(vg.parking?.some(Boolean));
  cell.buildings=[];
  const mats=makeMaterials();
  mats.trees=mats.facades=false;
  mats.terrain={heightAt:()=>310,ready:()=>true,res:20,tile:4800};
  const group=buildChunkMeshes(city,0,0,mats,'full');
  group.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for (const x of [19,36,60,78,101]) {
    ray.ray.origin.set(x,320,66.5);
    const top=ray.intersectObject(group,true)[0];
    assert.equal(top.object.geometry.attributes.surf?.getX(top.face.a),
      x===19 || x===78 ? SURF.asphalt : SURF.grass,'strip at '+x);
  }
});

test('only the grass beyond the kerb stone slopes below the footway',()=>{
  for (const drop of [0,.5,1]) {
    for (const x of [0,KERB_W]) assert.equal(vergeLift(5,drop,x,2),vergeLift(5,drop,x));
    assert.ok(vergeLift(5,drop,4.7,2)<vergeLift(5,drop,4.7,1)-.04);
    assert.ok(vergeLift(5,drop,5,2)>0);
  }
});

test('uphill path clears the lawn and carries walkers at the rendered height',()=>{
  const key='0,0';
  const sides=v=>[[v,v],[v,v]];
  const verge={ds:116,n:2,w:[[60,60],[17,17]],t:[[2,2],[1,1]],u:[1,1],d:sides(0),lv:true};
  const roads=[
    {_home:key,_id:1,t:'residential',d:1,w:8,p:[[2,60],[118,60]],_vg:verge},
    {_home:key,_id:2,t:'footway',s:'asphalt',d:0,w:1.8,p:[[2,69.8],[118,69.8]]},
  ];
  const cell={roads,green:[],paved:[],rails:[],trees:[],buildings:[],water:[]};
  const city={chunkIndex:new Map([[key,cell]]),tile:4800,pois:[],waterways:[]};
  const mats=makeMaterials();
  mats.trees=mats.facades=false;
  mats.terrain={heightAt:(x,z)=>310+(z-60)*.065,ready:()=>true,res:20,tile:4800};
  mats.ortho={orthoGroundMesh:(x,z)=>
    orthoQuad(x,z,{lx:0,lz:0,S:4},mats.terrain,new T.MeshLambertMaterial())};
  const group=buildChunkMeshes(city,0,0,mats,'full');
  group.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const corr=[roadCorr(roads[0],[2,60,118,60])];
  for (const x of [25,58,98]) {
    const own=mats.terrain.heightAt(x,69.8)+LAYER_Y.footway;
    const feet=slabLevel(cell,x,69.8,own,mats.terrain);
    assert.ok(feet<own-.3);
    assert.ok(groundUnder(x,69.8,311,corr,mats.terrain)<feet-.04);
    assert.ok(groundUnder(x,50.2,311,corr,mats.terrain)>feet+.4);
    for (const z of [69.05,69.8,70.55]) {
      ray.ray.origin.set(x,320,z);
      const top=ray.intersectObject(group,true)[0];
      assert.equal(top.object.geometry.attributes.surf?.getX(top.face.a),SURF.asphalt);
      assert.ok(Math.abs(top.point.y-feet)<.005);
    }
  }
});

test('only the inferred fringe of a mapped lawn yields to asphalt',()=>{
  const roads=[33,45,57,69].map(z=>({t:'footway',w:1.8,p:[[10,z],[110,z]],s:'asphalt'}));
  const green=[{t:'grass',o:[[15,8],[100,8],[100,31.5],[15,31.5]]}];
  const at=(s,square)=>{
    const grid=sealedGrid({roads:roads.map(r=>({...r,s,_square:square})),green},0,0);
    return z=>grid[Math.floor(z/SEAL_RES)*(120/SEAL_RES)+24];
  };
  const walk=at('asphalt');
  assert.equal(walk(33),0);
  assert.equal(walk(49),1);
  assert.equal(at('paving')(33),1);
  assert.equal(at('asphalt',{x0:10,x1:110,z0:32,z1:70,edges:[]})(33),1);
});

test('WebGPU reserves furrows for a surveyed crop and fades the grass over a loaded photo',()=>{
  const code=shader.replace(/\s+/g,'');
  assert.ok(code.includes('turf=max(cover,(1.-photo)*(1.-lot.g))'));
  assert.ok(code.includes('lawn=max(turf,photo*smoothstep('));
  assert.ok(code.includes('select(select(mineral,'+SURF.farm+',lot.g>.5&&photo<.5),'+SURF.grass+',lawn>.5)'));
  assert.ok(code.includes('bump*=contrast;'));
  assert.ok(code.includes('select(1.,.78*photoTurf,ortho)'));
  assert.ok(code.includes('overhead=coarse*(1.-meadow)*smoothstep('));
});
