import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFile} from 'node:fs/promises';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {installDummies}=await import('../js/characters/dummy.js');
const {seatedBody,updateSeated}=await import('../js/characters/seated.js');
const {prepareAvatar}=await import('../js/characters/avatars.js');
const {Vehicles,makeCabinShell,seatAnchor,detachCabin,VEHICLE_KINDS}=await import('../js/vehicles.js');
const {setDriver,setDoor,setPassenger,woundDriver,takeFallenDriver,setCrewRole}=await import('../js/cardoor.js');
const {SceneDraws}=await import('../js/webgpu/scene.js');
const {DriverRig}=await import('../js/driver-pose/rig.js');
const {chooseCollapse,collapsePose,silhouette}=await import('../js/driver-pose/collapse.js');
const {stockBodies,casualties}=await import('../js/characters/fallen-driver.js');
const {seatX}=await import('../js/seating.js');
const {GLTFLoader}=await import('../libs/GLTFLoader.js');
const dummy=installDummies();
const plans=new Map();
for (let seed=0;plans.size<6;seed++) {
  const plan=chooseCollapse({ai:{seed}}, {},1,false);
  plans.set(plan.kind,{plan,seed});
}

test('trip and generation choose a reproducible weighted fall, mirrored by the driving side',()=>{
  const counts={};
  for(let i=0;i<10000;i++){
    const a=chooseCollapse({ai:{trip:'42#g'+i}}, {},1,false);
    const b=chooseCollapse({ai:{trip:'42#g'+i,seed:123}}, {pid:99},-1,false);
    assert.deepEqual(a,{...b,dir:-b.dir});
    counts[a.kind]=(counts[a.kind]||0)+1;
    assert.notEqual(chooseCollapse({ai:{trip:'42#g'+i}},{},1,true).kind,'across');
  }
  assert.equal(Object.keys(counts).length,6);
  assert.ok(counts.across>650 && counts.across<950 && counts.bow>counts.wheel);
  assert.notDeepEqual(chooseCollapse({pursuit:{seed:0}},{},1,false),chooseCollapse({pursuit:{seed:1}},{},1,false));
});

function setup(){
  globalThis.__atc={graphicsApi:'webgpu'};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.05,110);
  const vehicles=new Vehicles(scene),draws=new SceneDraws();
  camera.position.set(0,1.3,1);camera.lookAt(0,1,-7);camera.updateMatrixWorld(true);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const crew=draws.seats.crew;
  const car=vehicles.add('fabia',0,-4,0);
  car.ai={seed:plans.get('across').seed,car};
  const st=car.mesh.userData.carState;
  let frame=10;
  function tick(dt=.05){
    vehicles.update(dt);
    scene.updateMatrixWorld(true);
    updateSeated(dt,camera);
    crew.prepare(scene,camera,frustum,null,{preset:'high'},++frame);
    draws.count=draws.boneCount=0;
    draws.instance(st.body,st.body.geometry,st.body.material,0,camera.position);
    return crew.active.get(st.body);
  }
  return {scene,vehicles,draws,crew,tick,car,st};
}

test('same wounded rig falls, stays down through LOD and door changes and leaves exactly once',()=>{
  const {tick,st,car,draws,vehicles}=setup();
  const live=tick().rig.cit;
  woundDriver(car,{view:8,u:.5,v:.53,head:false});
  assert.equal(tick().rig.cit,live);
  assert.equal(st.injured.body,live);
  assert.equal(st.injured.t,0);
  assert.equal(st.injured.hits.length,0);
  const marks=[];
  live.group.traverse(o=>{if(o.name==='bullet-stain')marks.push(o)});
  assert.equal(marks.length,1);
  const d=car.driver={pid:car.ai.seed,dead:true};
  setDriver(car,d);
  const f=st.fallen;
  assert.equal(f.plan.kind,'across');
  tick(.25);
  assert.equal(draws.instances[28],-3);
  assert.ok(f.detail.rig.arms[0].release>0 && f.detail.rig.arms[0].release<1);
  car.z=-30;
  assert.equal(tick(.6),undefined);
  assert.equal(draws.instances[28],-4);
  const final=f.silhouette.slice();
  assert.ok(final[8]>.03);
  const start=draws.instances[31]*16;
  const packed=draws.bones.slice(start,start+32);
  packed[3]=0; // the renderer carries the atlas row in this spare component
  assert.deepEqual(packed,final);
  car.z=-4;
  assert.equal(tick().rig.cit,live);
  setDriver(car,d);
  assert.equal(f,st.fallen);
  setDoor(car,0,1);
  assert.equal(tick().rig.cit,live);
  assert.equal(live.group.parent,car.mesh.userData.body);
  assert.deepEqual(f.silhouette,final);
  setDoor(car,0,0);
  detachCabin(car);
  assert.equal(tick().root,live.group.parent);
  assert.equal(takeFallenDriver(car),live);
  assert.equal(takeFallenDriver(car),undefined);
  assert.equal(tick(),undefined);
  assert.equal(draws.instances[28],-1);
  assert.equal(live.group.parent,null);
  assert.ok(marks[0].parent);
  live.dispose();vehicles.remove(car);
});

test('passenger and patrol, including a restored car and cleanup on removal',()=>{
  const {tick,st,car,vehicles}=setup();
  car.ai=null;car.police=true;car.pursuit={seed:plans.get('across').seed};
  setCrewRole(car,'police');
  const passenger=seatedBody(dummy[0],null,false);
  setPassenger(car,passenger);
  const live=tick().rig.cit;
  setDriver(car,{pid:car.pursuit.seed,dead:true},true);
  assert.equal(tick().rig.cit,live);
  const f=st.fallen;
  assert.equal(f.plan.kind,'inward');
  assert.equal(f.dKey,'@police');
  assert.equal(f.pose.x,1);
  assert.ok(f.silhouette[8]<0);
  setPassenger(car,null);
  tick();assert.equal(f.plan.kind,'inward');
  assert.equal(st.passenger,null);
  passenger.dispose();vehicles.remove(car);
  assert.equal(f.body,null);
  assert.equal(f.detail,null);
  assert.equal(casualties.has(st.far),false);
  assert.equal(stockBodies.has(st.body),false);
  assert.equal(live.group.children.length,0);
});

test('the room trip is stable on a cold restore and a newly occupied seat remains clear',()=>{
  const first=setup();
  first.car.ai.trip='slot-143#g15';
  first.tick();
  setDriver(first.car,{pid:3,dead:true});
  first.tick(.22);
  first.car.z=-121;
  first.tick(.75);
  first.car.z=-4;
  first.tick();
  const old=first.st.fallen;
  const next=setup();
  next.car.ai.trip=first.car.ai.trip;
  setDriver(next.car,{pid:82,dead:true},true);
  next.tick();
  assert.deepEqual(next.st.fallen.plan,old.plan);
  assert.equal(next.st.fallen.t,old.t);
  first.vehicles.remove(first.car);
  next.vehicles.remove(next.car);
  const {car,st,tick,vehicles}=setup();
  setDriver(car,{dead:true,pid:car.ai.seed},true);
  tick();
  const plan=st.fallen.plan;
  const before=st.fallen.silhouette[8];
  car.seats=[null,{}];car.z=-31;
  assert.equal(tick(),undefined);
  const after=st.fallen.silhouette[8];
  assert.ok(after<0 && before>0);
  assert.equal(st.fallen.plan,plan);
  car.seats=[];car.z=-4;tick();
  assert.equal(st.fallen.silhouette[8],after);
  setDriver(car,null);tick();
  assert.equal(casualties.has(st.body),false);
  vehicles.remove(car);
});

test('a remote casualty before character streaming still folds in the selected direction',()=>{
  const {car,draws,st,vehicles}=setup();
  setDriver(car,{dead:true,pid:car.ai.seed},true);
  assert.equal(st.fallen.body,undefined);
  draws.count=draws.boneCount=0;
  draws.instance(st.body,st.body.geometry,st.body.material,0,new T.Vector3());
  assert.equal(draws.instances[28],-4);
  const start=draws.instances[31]*16;
  assert.ok(draws.bones[start+8]>0);
  assert.equal(draws.bones[start+19],0);
  vehicles.remove(car);
});

async function avatar(id) {
  const bytes=await readFile(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
  const parts=[];
  scene.traverse(mesh=>{
    if(mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({mesh,name:mesh.name.startsWith('near_head')?'head':'body'});
  });
  return prepareAvatar({scene,parts,id,sex:id[0],kind:'adult',material:new T.MeshStandardMaterial()});
}

test('real rigs, all car interiors, six falls, no stretched arms or passage through the dash',async()=>{
  const avatars=[];
  for (const id of ['m06','f05','sm04','pm03','f12','fp02']) avatars.push(await avatar(id));
  const stats={};
  const record=(key,val,message)=>{
    if (!stats[key] || val>stats[key].val) stats[key]={val,message};
  };
  for (const side of [-1,1]) for (const kind of VEHICLE_KINDS) {
    const car={kind,color:0},seat=seatAnchor(car),{spec,steering}=makeCabinShell(car).userData;
    seat.x=side*Math.abs(seat.x);
    steering.position.x=side*Math.abs(steering.position.x);
    for (const av of avatars) {
      for (const {seed} of plans.values()) {
        const plan=chooseCollapse({ai:{seed}},{},-side,false);
        const cit=seatedBody(av,null,true);
        cit.group.position.x=seatX(seat.x);cit.group.position.y+=seat.y;cit.group.position.z=seat.z;
        const rig=new DriverRig(cit,seat,spec);
        const f={car,plan,st:{}};
        const name=kind+' '+av.id+' '+plan.kind+' '+side;
        let old;
        for (let frame=0;frame<=54;frame++) {
          f.t=frame/60;
          collapsePose(rig,f,steering);
          rig.update(steering,frame+1);
          silhouette(rig,f);
          const a=f.silhouette;
          assert.ok(a.every(Number.isFinite),name);
          const head=new T.Vector3().fromArray(a,8);
          record('dash',spec.dashZ+.11-head.z,name);
          record('head',Math.abs(head.x)+.097-spec.dw,name);
          if (plan.kind==='wheel' && frame===54 && spec.g) {
            const point=head.clone().sub(steering.position).applyQuaternion(steering.quaternion.clone().invert());
            const gap=kind==='roadster' ? Math.hypot(point.z,Math.max(0,point.y-.06))-.048 :
              Math.hypot(point.z,Math.max(0,point.y-spec.wheelR))-steering.geometry.userData.grip.tube;
            record('brow',gap,name);
            assert.ok(gap>.099,name+' head through wheel');
          }
          for (const arm of rig.arms) {
            assert.ok(Math.abs(arm.shoulder.distanceTo(arm.elbow)-arm.start.distanceTo(arm.mid))<.00001,name);
            assert.ok(Math.abs(arm.elbow.distanceTo(arm.wrist)-arm.mid.distanceTo(arm.end))<.00001,name);
            const elbow=arm.elbow.clone().multiplyScalar(rig.scale).add(cit.group.position);
            record('elbow',Math.abs(elbow.x)+.055-spec.dw,name+' '+frame);
            record('shoulder',Math.abs(arm.shoulder.x*rig.scale+cit.group.position.x)+.06-spec.dw,name+' '+frame);
            if(old)record('step',arm.wrist.distanceTo(old[arm.side])*rig.scale,name+' '+frame);
          }
          old={'-1':rig.arms[0].wrist.clone(),1:rig.arms[1].wrist.clone()};
        }
        cit.dispose();
      }
    }
  }
  if(process.env.SHOW_POSE) console.log(stats);
  for (const key of ['dash','head','shoulder','elbow']) assert.ok(stats[key].val<0,JSON.stringify(stats[key]));
  assert.ok(stats.step.val<.065,JSON.stringify(stats.step));
  assert.ok(stats.brow.val<.15,JSON.stringify(stats.brow));
});
