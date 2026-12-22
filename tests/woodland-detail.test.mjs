import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const T=await import('three');
const { woodMask }=await import('../js/forest-sites.js');
const { GrassMask,WOOD_GRASS }=await import('../js/grassmask.js');
const { litterTile,WoodlandMap,woodlandUniforms }=await import('../js/forest-litter.js');
const { ForestFloor }=await import('../js/forest-floor.js');
const { climate }=await import('../js/climate.js');
const { surfaceMaterial }=await import('../js/surfaces.js');
const { orthoDetail }=await import('../js/orthodetail.js');
const { farTemplate,crownColor,SP }=await import('../js/treeshapes.js');
const { Trees }=await import('../js/trees.js');
const { scans,renderDetail }=await import('../js/miru-material.js');

const square=(x,z,r)=>[[x,z],[x+r,z],[x+r,z+r],[x,z+r]];
function setup() {
  const cell={green:[{o:square(-16,-16,160),t:'wood',i:[square(20,40,18)]}],
    buildings:[],water:[{o:square(70,80,40)}],paved:[],rails:[],
    roads:[{p:[[62,0],[62,119]],w:3,t:'track'}]};
  const city={chunkIndex:new Map([['0,0',cell]])};
  return {city,terrain:{ready:()=>true,heightAt:()=>200},built:new Map([['0,0',{}]])};
}

test('the forest floor and grass leave holes, water and tracks clear',()=>{
  const {city}=setup();
  const cover=woodMask(city,0,0), grass=new GrassMask(city);
  grass.request('0,0');
  grass.step(100);
  assert.equal(cover[28+22*120],255);
  assert.equal(grass.heightAt(28,22),WOOD_GRASS);
  for(const [x,z] of [[27,50],[78,88],[62,59]]) {
    assert.equal(cover[x+120*z],0);
    assert.notEqual(grass.heightAt(x,z),WOOD_GRASS);
  }
  city.chunkIndex.get('0,0').green[0].t='park';
  assert.equal(woodMask(city,0,0),undefined);
});

test('one metre mask follows negative coordinates, refreshes after streaming and clears on departure',()=>{
  const grid=new WoodlandMap(), cells=new Map();
  const wood=new Uint8Array(120*120);
  wood[37+22*120]=255;
  cells.set('-1,-1',{wood});
  const read=(x,z)=>{
    const {x:cx,y:cz,z:k}=woodlandUniforms.uWoodCentre.value;
    const index=q=>Math.floor((.5+q*k)*360);
    return grid.map.image.data[index(x-cx)+360*index(z-cz)];
  };
  grid.update(cells,-2,-2);
  assert.equal(read(-82.5,-97.5),255);
  const old=grid.map.version;
  grid.update(cells,-1,-1);
  assert.equal(grid.map.version,old);
  grid.update(cells,1,-1);
  assert.equal(read(-82.5,-97.5),255);
  cells.set('-1,-1',{wood:new Uint8Array(120*120)});
  grid.update(cells,1,-1);
  assert.equal(read(-82.5,-97.5),0);
  grid.update(cells,700,400);
  assert.equal(woodlandUniforms.uWoodCentre.value.z,0);
  grid.dispose();
  assert.equal(woodlandUniforms.uWoodMask.value,null);
});

test('the packed litter is deterministic and tiles with filtered slopes',()=>{
  const a=litterTile(), b=litterTile();
  assert.deepEqual(a.image.data,b.image.data);
  assert.equal(a.image.data.length,512*512*4);
  assert.equal(a.wrapS,T.RepeatWrapping);
  assert.equal(a.wrapT,T.RepeatWrapping);
  assert.equal(a.generateMipmaps,true);
  assert.equal(a.minFilter,T.LinearMipmapLinearFilter);
  const d=a.image.data;
  for(let c=0;c<4;c++){
    const values=new Set();
    for(let i=c;i<d.length;i+=4)values.add(d[i]);
    assert.ok(values.size>150);
  }
  a.dispose(); b.dispose();
});

test('ground materials apply the same litter before weather without changing snow normals',()=>{
  for(const mat of [surfaceMaterial(),orthoDetail(new T.MeshLambertMaterial())]) {
    const lib=mat.isMeshStandardMaterial?'standard':'lambert';
    const sh={...T.ShaderLib[lib],uniforms:{}};
    mat.onBeforeCompile(sh);
    for(const k of Object.keys(woodlandUniforms))assert.equal(sh.uniforms[k],woodlandUniforms[k]);
    const src=sh.fragmentShader;
    assert.ok(src.includes('woodlandFloor(diffuseColor.rgb'));
    assert.ok(src.indexOf('woodlandFloor(diffuseColor.rgb')<src.indexOf('vec3 powder = atcPowder'));
    assert.ok(src.includes('vec3(woodSlope.x,0.,woodSlope.y)'));
    assert.ok(src.includes('vec3(snowSlope.x, 0., snowSlope.y)'));
    mat.dispose();
  }
});

test('low brush uses one bounded batch, hides for bare winter and never enters ballistics',t=>{
  const before=climate.bare, scene=new T.Scene(), floor=new ForestFloor(scene,setup());
  t.after(()=>{climate.bare=before;floor.dispose();});
  const pos={x:60,z:60};
  climate.bare=false;
  floor.update(pos);
  const m=floor.brush;
  assert.ok(m.visible && m.count>20 && m.count<640);
  assert.ok(m.geometry.attributes.position.count<800);
  assert.ok(m.instanceMatrix.array.every(Number.isFinite));
  assert.equal(m.castShadow,false);
  const rocks=floor.rocks.slice();
  const instances=m.instanceMatrix.array.slice();
  climate.bare=true;
  floor.update(pos);
  assert.equal(m.visible,false);
  assert.deepEqual(floor.rocks,rocks);
  climate.bare=false;
  floor.update(pos);
  assert.deepEqual(m.instanceMatrix.array,instances);
  floor.update({x:-500,z:2000});
  assert.equal(m.visible,false);
  floor.dispose();
  assert.equal(scene.children.length,0);
});

test('the nearest oak receives leaves even when the stream delivered 32 distant ones first',t=>{
  const scene=new T.Scene(), chunk=new T.Group();
  const world=setup();
  world.built.set('0,0',chunk);
  world.mats={crown:new T.MeshBasicMaterial()};
  const trees=new Trees(scene,world,null);
  const source=new T.InstancedMesh(farTemplate(),world.mats.crown,33);
  for(let i=0;i<33;i++){
    source.setMatrixAt(i,new T.Matrix4().makeTranslation(i===32?3:12+i,5,0));
    source.setColorAt(i,crownColor({sp:SP.OAK,light:0,variant:0},new T.Color()));
  }
  chunk.add(source);
  const state=[renderDetail,scans.alpha,scans.leaves];
  const saved=state.map(o=>o.value);
  t.after(()=>state.forEach((o,i)=>o.value=saved[i]));
  state.forEach(o=>o.value=1);
  trees._rebuild(0,0);
  const detailed=trees.pools.get(64+SP.OAK*2);
  assert.equal(trees.count,33);
  assert.equal(detailed.count,32);
  assert.ok(Array.from({length:32},(_,i)=>detailed.instanceMatrix.array[i*16+12]).includes(3));
});

test('sprays sample the branch above the solid part of the atlas and use one cutout in both passes',async()=>{
  const { avenueLinden }=await import('../js/treemodels.js');
  const { sprayMaterial }=await import('../js/miru-trees.js');
  const { nearTreeMaterial,treeDepthMaterial }=await import('../js/treeshader.js');
  for(const sp of [SP.OAK,SP.LINDEN,SP.BIRCH]) {
    const model=avenueLinden(1,sp);
    const uv=model.attributes.sprayUV;
    let leaves=0;
    for(let i=0;i<uv.count;i++){
      if(uv.getX(i)<0)continue;
      assert.ok(uv.getX(i)>.51 && uv.getX(i)<.85 && uv.getY(i)>.39 && uv.getY(i)<.98);
      leaves++;
    }
    assert.ok(leaves>0 && leaves<=2400);
    model.dispose();
  }
  for(const depth of [true,false]){
    const m=sprayMaterial(depth?treeDepthMaterial('near'):nearTreeMaterial(),depth);
    const sh={...T.ShaderLib[depth?'depth':'lambert'],uniforms:{}};
    m.onBeforeCompile(sh);
    assert.ok(m.defines.ATC_LEAF_SPRAYS);
    assert.equal(sh.uniforms.uCutout,scans.alpha);
    assert.ok(sh.fragmentShader.includes('texture2D(uCutout,vSpray)'));
    if(!depth)assert.ok(sh.fragmentShader.indexOf('texture2D(uSprays,vSpray)') < sh.fragmentShader.indexOf('vec3 tBark ='));
    m.dispose();
  }
});
