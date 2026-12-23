import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GrassMask, _test } from '../js/grassmask.js';
import { vergeHeights } from '../js/vergegrass.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Grass }=await import('../js/grass.js');
const { GrassAccess }=await import('../js/grass-access.js');

const rect=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const cell=(props={})=>({green:[],roads:[],buildings:[],trees:[],water:[],paved:[],rails:[],...props});
const cityOf=(props)=>({chunkIndex:new Map([['0,0',cell(props)]])});

test('a late camera move uses the existing grass reserve before the next simulation tick',()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const grass=new Grass(scene,{terrain:{heightAt:()=>217}},cityOf({}));
  grass.follow({x:48,y:220,z:48},.016);
  grass._fill(Infinity);
  const layer=grass.layers[0];
  assert.ok(layer.full>layer.inner);
  const rig=new T.Group();
  rig.add(camera);
  for (const [x,count] of [[48,layer.inner],[33,layer.full],[48,layer.inner]]) {
    rig.position.set(x,220,48);
    rig.updateMatrixWorld(true);
    layer.mesh.onBeforeRender(null,scene,camera);
    assert.equal(layer.mesh.count,count);
    assert.equal(scene.userData.grass.turf,count);
  }
  grass.setEnabled(false);
});

test('a broad grass parcel stays tall across chunks, a strip stays mown, sports and hard surfaces win',()=>{
  const c=cell({
    green:[{t:'pitch',o:rect(70,50,20,20)}, {t:'grass',o:rect(40,20,180,90)},
      {t:'grass',o:rect(5,2,900,8)}],
    roads:[{t:'footway',w:2,p:[[40,45],[230,45]]}],
    paved:[{t:'parking',o:rect(96,60,10,12)}],
  });
  const mask=new GrassMask({chunkIndex:new Map([['0,0',c],['1,0',c]])},{classAt:()=>1});
  mask._build('0,0');
  mask._build('1,0');
  assert.equal(mask.heightAt(50,5),_test.MOWN);
  for (const x of [119,121]) assert.equal(mask.heightAt(x,35),_test.MEADOW);
  for (const [x,z] of [[48,45],[99,63],[76,54],[18,30]]) assert.equal(mask.heightAt(x,z),0);
});

test('an industrial parcel distinguishes the exposed bed, solid gravel and superimposed parking',()=>{
  const city=cityOf({paved:[{t:'yard',o:rect(0,0,120,120)},
    {t:'parking',o:rect(35,35,20,20)},{t:'yard',s:'concrete',o:rect(60,40,20,20)}]});
  const material={userData:{orthoDetail:true},map:null};
  const built=new Map([['0,0',{children:[{material}]}]]);
  const mask=new GrassMask(city,null,null,built);
  mask._build('0,0');
  assert.ok(mask.heightAt(15,35)>0);
  assert.equal(mask.heightAt(50,50),0);
  assert.equal(mask.heightAt(70,50),0);
  assert.ok(!mask.yards.changed());
  material.map={};
  assert.ok(mask.yards.changed());
  mask.yards.seen.clear();
  assert.equal(mask.heightAt(15,35),0);
  built.clear();
  assert.ok(mask.yards.changed());
  mask.yards.seen.clear();
  assert.equal(mask.heightAt(15,35),0);
});

test('a late entrance masks treads and paving along its real normal and releases them on demotion',()=>{
  const paths=new GrassAccess(), models=new Map();
  const world={interiors:{models}};
  const door={x:-3,z:17,nx:.6,nz:-.8,w:1.55};
  const inside=(t,u)=>paths.contains(door.x+door.nx*t+door.nz*u,
    door.z+door.nz*t-door.nx*u,{distance:Infinity});
  assert.equal(paths.update(world,-3,17),false);
  models.set(4,{plan:{block:{entrances:[door]},approach:[{start:1.19,end:4.7}]}});
  assert.ok(paths.update(world,-3,17));
  assert.equal(paths.update(world,-3,17),false);
  for (let t=.1;t<=4.7;t+=.1) assert.ok(inside(t,.81));
  assert.ok(inside(.9,.95));
  assert.equal(inside(2.4,1.3),false);
  assert.equal(inside(5.2,0),false);
  models.clear();
  assert.ok(paths.update(world,-3,17));
  assert.equal(inside(.9,0),false);
});

test('a graded pavement protects the back slope while the planted bank takes its true height',()=>{
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,221.5,0, 0,221.1,2, 2,221.5,0, 2,221.1,2, 2,221.5,0, 0,221.1,2,
  ],3));
  g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(12),2));
  g.setAttribute('surf',new T.Uint8BufferAttribute([1,1,1,12,12,12],1));
  const group=new T.Group();
  group.add(new T.Mesh(g));
  const hard=new Uint8Array(4), heights=new Float32Array(4);
  vergeHeights(new Map([[0,group]]),{i0:0,j0:0,i1:1,j1:1,cx:1,cz:1},1,heights,()=>.25,hard);
  assert.deepEqual([...hard],[0,0,0,1]);
  assert.ok(Math.abs(heights[0]-221.45)<.001);
  assert.ok(Number.isNaN(heights[3]));
});

test('a teleport abandons the old queue, publishes no empty foreground and follows a late height tile',()=>{
  const city=cityOf();
  city.chunkIndex.set('30,-5',cell());
  let onHeight, y=182;
  const terrain={tile:4800,heightAt:()=>y,onTileLoaded:cb=>{onHeight=cb}};
  const scene=new T.Scene(), grass=new Grass(scene,{terrain},city);
  const live=scene.userData.grass;
  const run=()=>{
    for(let n=0;n<200 && !live.ready;n++) grass.update(3660,-540,.016);
    assert.ok(live.ready);
    assert.ok(live.turf>25000 && live.tuft>0);
    assert.deepEqual([live.x,live.z],[3660,-540]);
  };
  grass._start(60,60);
  grass._px=60;grass._pz=60;
  const swap=grass._swap.bind(grass);
  grass._swap=(l,p)=>{
    assert.equal(p.ex,3660);
    assert.ok(!p.missed && p.n>0);
    swap(l,p);
  };
  run();
  const root=()=>grass.layers[0].mesh.instanceMatrix.array[13];
  assert.ok(Math.abs(root()-y)<.05);
  y=238;
  onHeight({tx:0,tz:-1});
  assert.ok(!live.ready);
  run();
  assert.ok(Math.abs(root()-y)<.05);
  assert.ok(scene.children.every(m=>m.receiveShadow && !m.castShadow));
  grass.setEnabled(false);
  assert.ok(!live.enabled && !live.ready && !live.turf && !live.tuft);
  grass.setEnabled(true);
  run();
  grass.setEnabled(false);
});

test('a hillside path leaves a planted bank only where the drawn slope is available',()=>{
  const c=cityOf({roads:[{t:'footway',w:2,p:[[2,64],[115,64]]}]});
  const terrain={heightAt:(x,z)=>z<63 ? 215 : 210,ready:()=>true};
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,1.2,0, 0,0,4, 4,1.2,0, 4,0,4,
  ],3));
  g.setIndex([0,1,2,2,1,3]);
  const chunk=new T.Group(), mesh=new T.Mesh(g);
  chunk.position.set(60,210,60);
  mesh.material.userData.orthoDetail=true;
  chunk.add(mesh);
  const mask=new GrassMask(c,null,terrain,new Map([['0,0',chunk]]));
  mask._build('0,0');
  const edge={};
  assert.equal(mask.heightAt(59,61,false,edge),0);
  assert.ok(mask.heightAt(61,61,false,edge)>0);
  assert.ok(edge.dynamic && Math.abs(edge.floor-210.9)<1e-5);
  assert.equal(mask.heightAt(61,63.4,false,edge),0);
  assert.ok(Number.isNaN(edge.floor));
});

test('root coverage is anchored on both sides of a world wrap and clears on disable',async()=>{
  const {publishRoots,grassBedUniforms:u}=await import('../js/grass-bed.js');
  const a=new Float32Array(2*16);
  a[12]=4800.1; a[14]=-4799.5;
  a[28]=4799.5; a[30]=-4800.1;
  publishRoots({mesh:{instanceMatrix:{array:a}},full:2},4800,-4800);
  const {data,width}=u.uRootDensity.value.image;
  assert.equal(4800%(width*2),0);
  assert.equal(u.uRootDensity.value.wrapS,T.RepeatWrapping);
  assert.equal(u.uRootDensity.value.wrapT,T.RepeatWrapping);
  assert.equal(data[0],15);
  assert.equal(data[data.length-2],15);
  assert.equal(u.uRootCentre.value.z,1);
  publishRoots(null);
  assert.equal(u.uRootCentre.value.z,0);
});

test('distant lawn keeps its bed past 29 m, across a turf-only rebuild and up to the path',async()=>{
  const {grassBedUniforms:u}=await import('../js/grass-bed.js');
  const grass=new Grass(new T.Scene(),{terrain:{heightAt:()=>218}},cityOf());
  // The dense disc cannot reach the second lawn. A bare corridor separates
  // the two, and the far ring finishes after the foreground.
  grass.mask.heightAt=(x,z)=>Math.abs(z)<12 && (Math.abs(x)<20 || (x>76 && x<100)) ? 13 : 0;
  grass._start(0,0);
  grass._fill(Infinity);
  const {data,width}=u.uRootDensity.value.image;
  const sample=x=>data.slice(2*Math.floor(x/2),2*Math.floor(x/2)+2);
  assert.ok(width*2>2*grass.layers[1].radius);
  assert.ok(sample(8)[0]>0);
  assert.deepEqual([...sample(56)],[0,0]);
  const far=data.filter((_,i)=>i%2);
  assert.ok(far.slice(40,48).every(v=>v>40));
  assert.equal(u.uTuftCentre.value.z,1);
  grass._start(14,0,true);
  grass._fill(Infinity);
  assert.equal(u.uRootCentre.value.x,14);
  assert.equal(u.uTuftCentre.value.x,0);
  assert.deepEqual(data.filter((_,i)=>i%2),far);
  grass.setEnabled(false);
  assert.equal(u.uRootCentre.value.z,0);
  assert.equal(u.uTuftCentre.value.z,0);
});

test('one isolated tuft covers a dark gap across the texture seam but stops one cell away',async()=>{
  const {publishRoots,grassBedUniforms:u}=await import('../js/grass-bed.js');
  const a=new Float32Array(16);
  a[12]=320.2; a[14]=-319.8;
  const layer={name:'tuft',mesh:{instanceMatrix:{array:a}},full:1};
  publishRoots(layer,320,-320);
  const {data,width}=u.uRootDensity.value.image;
  const at=(x,z)=>data[2*(x+z*width)+1];
  assert.ok(at(0,0)>at(1,0) && at(1,0)>0);
  assert.equal(at(width-1,0),at(1,0));
  assert.equal(at(0,width-1),at(0,1));
  assert.equal(at(2,0),0);
  assert.equal(at(width-2,0),0);
  publishRoots({...layer,full:0},320,-320);
  assert.equal(at(0,0),0);
  publishRoots(null);
});

test('the ortho material uses both rings for dark photos before contact shadows',async()=>{
  const {orthoDetail}=await import('../js/orthodetail.js');
  const {grassBedUniforms:u}=await import('../js/grass-bed.js');
  const mat=orthoDetail(new T.MeshLambertMaterial());
  const shader={...T.ShaderLib.lambert,uniforms:{}};
  mat.onBeforeCompile(shader);
  const src=shader.fragmentShader;
  assert.equal(shader.uniforms.uTuftCentre,u.uTuftCentre);
  assert.equal(shader.uniforms.uRootDensity,u.uRootDensity);
  const period=2*u.uRootDensity.value.image.width;
  assert.ok(src.includes(`texture2D(uRootDensity,vGroundXZ/${period.toFixed(1)}).rg`));
  assert.match(src,/max\(roots\.r,roots\.g\).*darkPhoto/);
  const end=new Grass(new T.Scene(),{},{}).layers[1].fade1;
  assert.ok(src.includes(`,${end}.,rootDistance)`));
  assert.match(src,/sampledDiffuseColor\.rgb,bed,cover[\s\S]+uTownOrigin\.w>0/);
  mat.dispose();
});
