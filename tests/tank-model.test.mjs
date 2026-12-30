import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {equipVehicle,releaseVehicle,updateVehicle,kickGun}=await import('../js/police-gear.js');
const {BARREL}=await import('../js/police-vehicles.js');
const {SceneDraws,STRIDE}=await import('../js/webgpu/scene.js');

function tank(t){
  const mesh=new T.Group(), body=new T.Mesh();
  mesh.add(body);
  const state=mesh.userData.carState={body,lit:true,brake:false};
  const car={mesh,x:0,y:0,z:0};
  equipVehicle(car,'tank');
  t.after(()=>releaseVehicle(car));
  const part=name=>car.armourModel.getObjectByName(name);
  return {car,state,part};
}

test('armoured assemblies stay shared, indexed and within the original footprint',t=>{
  const {part,car}=tank(t), next=tank(t);
  const hatch=part('hatch-rim').geometry.index.count+part('driver-hatch').geometry.index.count;
  let near=hatch/3, far=hatch/3;
  for(const name of ['hull','tracks','tracks-right','barrel','turret']){
    const obj=part(name), g=obj.geometry;
    assert.equal(g,next.part(name).geometry);
    for(const a of Object.values(g.attributes)){
      assert.equal(a.count,g.attributes.position.count);
      assert.ok(a.array.every(Number.isFinite), name);
    }
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    const base=g.userData.responseBaseCount;
    assert.ok(base>0 && base<g.index.count && base%3===0, name);
    const instances=name.startsWith('tracks') ? 64 : 1;
    if(instances>1) assert.equal(obj.count,instances);
    near+=instances*g.index.count/3;
    far+=instances*base/3;
    if(name!=='barrel'){
      const box=new T.Box3().setFromObject(obj);
      assert.ok(Math.max(-box.min.x,box.max.x)<=car.wid/2,name);
      if(name!=='turret') assert.ok(Math.max(-box.min.z,box.max.z)<=car.len/2,name);
      if(instances>1){
        assert.ok(Math.max(-box.min.x,box.max.x)<1.533,'pins must clear the side skirt');
        const p=g.attributes.position, mat=new T.Matrix4(), v=new T.Vector3();
        let low=Infinity;
        for(let i=0;i<instances;i++){
          obj.getMatrixAt(i,mat);
          for(let j=0;j<p.count;j++) low=Math.min(low,v.fromBufferAttribute(p,j).applyMatrix4(mat).y);
        }
        assert.ok(low>=0 && low<.01,'contact '+low);
      }
    }
  }
  t.diagnostic('Triangles including both animated belts, near '+near+', far '+far);
  assert.ok(near<24000 && far<9600);
});

test('muzzle is hollow and tracks the shot through recoil, with clearance for the sliding hatch',t=>{
  const {part,car}=tank(t);
  const gun=part('barrel'), turret=part('turret'), lid=part('driver-hatch');
  const p=gun.geometry.attributes.position;
  let tip=0;
  for(let i=0;i<p.count;i++){
    assert.ok(p.getZ(i)>=-BARREL-1e-5);
    if(Math.abs(p.getZ(i)+BARREL)<1e-5){
      assert.ok(Math.hypot(p.getX(i),p.getY(i))>.06);
      tip++;
    }
  }
  assert.ok(tip>20);
  const ray=new T.Raycaster(new T.Vector3(0,0,-1.05-BARREL-.1),new T.Vector3(0,0,1));
  ray.ray.origin.y=turret.position.y+gun.position.y;
  car.mesh.updateMatrixWorld(true);
  const hit=ray.intersectObject(gun)[0];
  assert.ok(hit && hit.distance>.45);
  const {x,y,z}=lid.position;
  // The moving lid is round, with a much narrower handle on top.
  function inSlide(v){
    const gap=Math.max(0,v.x-x,x-.69-v.x);
    return (Math.abs(v.y-y)<=.03 && Math.hypot(gap,v.z-z)<=.346) ||
      (gap<=.095 && Math.abs(v.y-y-.048)<=.02 && Math.abs(v.z-z+.19)<=.0275);
  }
  for(const angle of [0,.25,.35,.45,.5,.55,.57,.6,.7,-1.1,Math.PI]){
    turret.rotation.y=angle;
    gun.rotation.x=-.14;
    kickGun(car);
    for(const dt of [0,.06,.8]){
      const m=updateVehicle(car,dt);
      const pos=gun.localToWorld(new T.Vector3(0,0,-BARREL));
      assert.ok(pos.distanceTo(m)<1e-5);
      for(const obj of [gun,turret]){
        const attr=obj.geometry.attributes.position, v=new T.Vector3();
        for(let i=0;i<attr.count;i++){
          v.fromBufferAttribute(attr,i).applyMatrix4(obj.matrixWorld);
          if(inSlide(v)) assert.fail([obj.name,angle,dt,v.toArray()].join(' '));
        }
      }
    }
  }
});

test('the hull alone receives driver lighting and casts the road silhouette',t=>{
  const {part,state}=tank(t);
  const d=new SceneDraws(), eye=new T.Vector3(-3,1.8,-7);
  d.count=d.boneCount=0;
  d.dark=true;
  function pack(name){
    const o=part(name), k=STRIDE*d.count;
    d.instance(o,o.geometry,o.material,0,eye);
    return [d.instances[k+20],d.instances[k+21],d.instances[k+38]];
  }
  assert.deepEqual(pack('hull'),[1,0,-2]);
  assert.ok(d.lenses.count>0);
  assert.deepEqual(pack('turret'),[0,0,-3]);
  assert.deepEqual(pack('barrel'),[0,0,-4]);
  assert.equal(d.carShades.length,1);
  state.body.userData.headlights=false;
  state.brake=true;
  assert.deepEqual(pack('hull'),[0,1,-2]);
});
