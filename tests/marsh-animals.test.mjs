import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { MarshAnimals }=await import('../js/water/marsh-animals/index.js');
const { survey, course, distance }=await import('../js/water/marsh-animals/sites.js');
const { packVertices }=await import('../js/webgpu/geometry.js');
const { marshBlock }=await import('../js/water/marsh-ground.js');
const { marshSites }=await import('../js/water/marsh-plants.js');

const eye={x:1,z:0},summer={snow:0,rain:0,autumn:0};
function finish(gen) {
  let step;
  do step=gen.next(); while(!step.done);
  return step.value;
}
function sample(x,z) {
  const water=220+.01*z,bed=water-Math.min(.18,.12*x-.012);
  return {water,y:bed,depth:Math.max(0,water-bed),mud:water-bed>-.08,sx:0,sz:.01};
}
function layer(at=sample) {
  const world={terrain:{heightAt:()=>220}};
  const marsh={at,cells:new Map([[0,{}]]),revision:0,nearby:()=>[]};
  return {scene:new T.Scene(),marsh,world,preset:'ultra',pools:new Map(),group:{visible:true}};
}
function ready(a,night=0) {
  do a.update(eye,summer,night,.016); while(a.job);
  return a;
}

test('no animals on dry land, in a sheet too shallow for swimming or in unloaded blocks',()=>{
  for(const sample of [()=>null,()=>({water:2,y:3,depth:0}),()=>({water:3,y:2.96,depth:.04})]) {
    const a=ready(new MarshAnimals(layer(sample)));
    assert.ok(!a.sites.pond);
    assert.equal(a.sites.frogs.length,0);
    assert.equal(a.layer.scene.children.length,0);
  }
});

test('entire route fits the pool, is stable across surveys and reroutes around newly streamed trunks',()=>{
  const wet=layer(),found=finish(survey(wet,eye,24,3));
  assert.ok(found.pond);
  const kept=finish(survey(wet,{x:2,z:5},24,3,found));
  assert.equal(kept.pond,found.pond);
  const trunk=course(kept.pond,.16);
  wet.world.trunksNear=(x,z,r,y,out)=>{out.push(trunk.x,trunk.z,.42);return 1;};
  const next=finish(survey(wet,eye,24,3,kept));
  assert.notEqual(next.pond,found.pond);
  for(let t=0;t<6.29;t+=.011) {
    const p=course(next.pond,t);
    assert.ok(sample(p.x,p.z).depth>.07);
    assert.ok(distance(p,trunk)>.70);
  }
});

test('frog routes have two ground contacts, a submerged landing and clearance from reeds',()=>{
  const wet=layer(),sites=finish(survey(wet,eye,24,3));
  assert.equal(sites.frogs.length,3);
  for(const f of sites.frogs) {
    const [a,b,c]=f.path;
    for(const p of [a,b]) assert.equal(p.y,sample(p.x,p.z).y);
    assert.ok(sample(c.x,c.z).depth>=.054);
    assert.ok(distance(a,b)>.4 && distance(b,c)>.72);
  }
  const reed=sites.frogs[0];
  const plant=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial(),1);
  plant.setMatrixAt(0,new T.Matrix4().makeTranslation(reed.x,220,reed.z));
  wet.pools.set('reed',plant);
  const next=finish(survey(wet,eye,24,3,sites));
  assert.ok(next.frogs.every(f=>f.path.every(p=>distance(reed,p)>.39)));
});

test('WebGPU vertices carry skin weights and lit colours at natural dimensions',()=>{
  const a=ready(new MarshAnimals(layer()));
  assert.equal(a.actors.length,5);
  for(const [i,{mesh}] of a.actors.entries()) {
    const g=mesh.geometry,attr=g.attributes;
    const packed=packVertices(attr);
    assert.ok(mesh.castShadow && mesh.receiveShadow && mesh.material.vertexColors);
    assert.ok(mesh.isSkinnedMesh && mesh.skeleton.bones.length>=3);
    g.computeBoundingBox();
    const size=g.boundingBox.getSize(new T.Vector3());
    assert.ok(i<2?size.x>.52 && size.x<.61:size.x>.1 && size.x<.125);
    assert.ok(attr.position.count<5000);
    assert.ok(packed.byteLength===48*attr.position.count);
    for(let n=0;n<attr.position.count;n++) {
      assert.ok(Math.abs(attr.skinWeight.getX(n)+attr.skinWeight.getY(n)-1)<1e-6);
      assert.ok(attr.skinIndex.getX(n)<mesh.skeleton.bones.length);
    }
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite));
  }
});

test('pair stays spaced and afloat, frogs launch, splash, surface and return',()=>{
  const a=ready(new MarshAnimals(layer()));
  const [male,hen,frog]=a.actors;
  const phases=new Set();
  let splash=false,top=0,kick=0;
  for(let i=0;i<720;i++) {
    a.update(eye,summer,0,1/30);
    assert.ok(distance(male.mesh.position,hen.mesh.position)>.62);
    for(const {mesh} of [male,hen]) {
      const {x,y,z}=mesh.position;
      assert.ok(Math.abs(y-sample(x,z).water)<.0031);
    }
    const {x,y,z}=frog.mesh.position;
    phases.add(frog.step);
    splash||=frog.contact.visible && frog.step===2;
    top=Math.max(top,y-sample(x,z).y);
    kick=Math.max(kick,Math.abs(frog.mesh.skeleton.bones[2].rotation.y));
    if(!frog.air && frog.step!==2) assert.ok(Math.abs(y-sample(x,z).y)<1e-6);
  }
  assert.ok(splash && kick>2.2 && top>.12);
  assert.equal(phases.size,4);
});

test('a wader further along the swimming route turns the birds and sends frogs to cover',()=>{
  const a=ready(new MarshAnimals(layer())),pond=a.sites.pond;
  const player=course(pond,pond.angle+.86/pond.a);
  for(let i=0;i<100;i++) {
    a.update(eye,summer,0,.03,player);
    for(const bird of a.actors.slice(0,2)) assert.ok(bird.mesh.visible);
  }
  assert.ok(pond.direction===-1 || pond.pace<.25);
  const frog=a.actors[2];
  for(let i=0;i<300;i++) a.update(eye,summer,0,.03,frog.site);
  assert.equal(frog.step,2);
  assert.ok(!frog.mesh.visible);
});

test('frog toes clear the mud during the kick and approach to landing',()=>{
  const a=ready(new MarshAnimals(layer())),frog=a.actors[2];
  const p=new T.Vector3(),mesh=frog.mesh;
  let low=1,heel=0;
  for(let i=0;i<1500;i++) {
    a.update(eye,summer,0,.013);
    if(!frog.air) continue;
    mesh.updateMatrixWorld(true);
    for(let n=0;n<mesh.geometry.attributes.position.count;n+=3) {
      mesh.getVertexPosition(n,p);
      heel=Math.min(heel,p.x);
      p.applyMatrix4(mesh.matrixWorld);
      low=Math.min(low,p.y-sample(p.x,p.z).y);
    }
  }
  assert.ok(low>-.003,'clearance in metres '+low);
  assert.ok(heel<-.13,'leg extension in metres '+heel);
});

test('refreshing vegetation while a frog is airborne preserves the flight',()=>{
  const a=ready(new MarshAnimals(layer()));
  const frog=a.actors[2];
  for(let i=0;i<300 && !frog.air;i++) a.update(eye,summer,0,.026);
  assert.ok(frog.air>0);
  const {site,air}=frog;
  a.layer.shown={...eye};
  do a.update(eye,summer,0,0); while(a.job);
  assert.equal(frog.site,site);
  assert.equal(frog.air,air);
});

test('dusk slows swimming, quality caps populations, winter and unload release all meshes',()=>{
  const a=ready(new MarshAnimals(layer()));
  const duck=a.sites.pond;
  const before=duck.angle;
  a.update(eye,summer,0,.06);
  const day=duck.angle;
  a.update(eye,summer,1,.06);
  assert.ok(duck.angle-day<(day-before)*.32);
  a.layer.preset='low';
  ready(a);
  assert.equal(a.actors.filter(v=>v?.mesh.visible).length,2);
  a.update(eye,{...summer,bare:true},0,.04);
  assert.equal(a.layer.scene.children.length,0);
  ready(a);
  a.layer.marsh.cells.clear();
  a.update(eye,summer,0,.04);
  assert.equal(a.layer.scene.children.length,0);
  a.dispose();
});

test('mapped wetland generator and its rush and plant batches leave usable habitats',()=>{
  const wet=layer();
  const area={id:'a',t:'marsh',o:[[-80,-80],[80,-80],[80,80],[-80,80]]};
  wet.world.city={chunkIndex:new Map()};
  wet.world.mats={water:null};
  const b=finish(marshBlock(wet.world,[area],0,0,false,null));
  wet.marsh.at=(x,z)=>b.at(x,z);
  wet.marsh.nearby=()=>[b];
  const sites=[];
  finish(marshSites(sites,wet.marsh,[b],15,15,'ultra',true,false));
  for(const p of sites) {
    if(!wet.pools.has(p.kind)) wet.pools.set(p.kind,{count:0,visible:true,instanceMatrix:{array:[]}});
    const m=wet.pools.get(p.kind);
    const size=p.kind==='pad'?p.h:1;
    new T.Matrix4().makeScale(size,1,size).setPosition(p.x,p.y,p.z).toArray(m.instanceMatrix.array,16*m.count++);
  }
  const result=finish(survey(wet,{x:15,z:15},26,3));
  assert.ok(result.pond);
  assert.ok(result.frogs.length>0);
});
