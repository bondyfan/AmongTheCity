import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {CAR} from '../js/config.js';
import {seatX} from '../js/seating.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {installDummies}=await import('../js/characters/dummy.js');
const {seatedBody,whoIs}=await import('../js/characters/seated.js');
const {Vehicles,attachCabin,detachCabin,eyeAnchor,makeCabinShell,seatAnchor,CAR_KINDS}=await import('../js/vehicles.js');
const {setDriver}=await import('../js/cardoor.js');
const {FirstPerson}=await import('../js/first-person/view.js');
const {turnWheel}=await import('../js/driver-pose/wheel.js');
const {DriverRig}=await import('../js/driver-pose/rig.js');
const {glassFor}=await import('../js/driver-pose/glazing.js');
const {SceneDraws,STRIDE}=await import('../js/webgpu/scene.js');
const people=installDummies();
const kinds=[...CAR_KINDS,'roadster','semi','trolleybus'];
const toCar=(rig,v)=>v.clone().multiplyScalar(rig.scale).add(rig.cit.group.position);

function distanceToRim(wheel,p) {
  const {path}=wheel.geometry.userData.grip;
  const local=p.clone().sub(wheel.position).applyQuaternion(wheel.quaternion.clone().invert());
  let error=Infinity;
  for(let i=0;i<path.length;i+=2){
    const j=(i+2)%path.length;
    const dx=path[j]-path[i],dy=path[j+1]-path[i+1];
    const x=local.x-path[i],y=local.y-path[i+1];
    const t=T.MathUtils.clamp((dx*x+dy*y)/(dx*dx+dy*dy||1),0,1);
    error=Math.min(error,Math.hypot(x-dx*t,y-dy*t,local.z));
  }
  return error;
}

test('the drawn wrists, elbows, shoulders and first-person palms follow the same wheel through lock and return',()=>{
  const view=new FirstPerson();
  for(const kind of kinds) {
    const car={kind,color:0x104050,mesh:new T.Group()};
    const seat=seatAnchor(car),eye={...eyeAnchor(car),driver:true};
    const exterior=makeCabinShell(car).userData;
    const cabin=attachCabin(car).userData;
    const wheel=exterior.steering;
    assert.ok(wheel.geometry===cabin.steering.geometry);
    const {spec}=exterior;
    const yoke=wheel.geometry.userData.grip.yoke;
    for(const av of people){
      const cit=seatedBody(av,null,true);
      cit.group.position.x=seatX(seat.x);cit.group.position.z=seat.z;
      const rig=new DriverRig(cit,seat,spec);
      const old=[],middle=[];
      for(let f=0;f<=240;f++){
        const steer=CAR.steerMax*(f<=60 ? f/60 : f<=180 ? (120-f)/60 : (f-240)/60);
        turnWheel(exterior,steer);turnWheel(cabin,steer);
        view.step(1/60,null,null,{_cit:cit},car,eye,false);
        rig.update(wheel,f);
        assert.ok(Math.abs(wheel.rotation.z+steer*(yoke?1.34/CAR.steerMax:11))<1e-6);
        for(const leg of rig.legs) {
          const foot=toCar(rig,leg.ankle.clone().applyMatrix4(leg.shoe));
          assert.ok(foot.y>spec.floorY+.065 && foot.z>spec.cowlZ+.14,kind+' footwell');
        }
        for(let i=0;i<2;i++){
          const arm=rig.arms[i], palm=view.rig.arms[i].hand;
          const wrist=toCar(rig,arm.wrist), elbow=toCar(rig,arm.elbow), shoulder=toCar(rig,arm.shoulder);
          const socket=cit.parts[i?'handR':'handL'];
          const actual=new T.Vector3().setFromMatrixPosition(socket.matrix).multiplyScalar(cit.group.scale.x).add(cit.group.position);
          assert.ok(actual.distanceTo(wrist)<.00001,kind+' wrist skin');
          assert.ok(palm.position.distanceTo(arm.position)<.00001,kind+' views');
          assert.ok(distanceToRim(wheel,palm.position)<1e-5,kind+' rim');
          assert.ok(Math.abs(elbow.x)+.05<spec.dw,kind+' door '+elbow.x);
          assert.ok(wrist.z>spec.dashZ && wrist.y<spec.linerY,kind+' fascia or roof');
          assert.ok(Math.abs(arm.shoulder.distanceTo(arm.elbow)-arm.start.distanceTo(arm.mid))<1e-5);
          assert.ok(Math.abs(arm.elbow.distanceTo(arm.wrist)-arm.mid.distanceTo(arm.end))<1e-5);
          if(f===0)middle.push([wrist,elbow,shoulder]);
          if(f===60||f===180)for(const [j,v] of [wrist,elbow,shoulder].entries())
            assert.ok(v.distanceTo(middle[i][j])>.003,kind+' joint '+j);
          if(f===120||f===240)assert.ok(wrist.distanceTo(middle[i][0])<1e-6);
          if(f)assert.ok(wrist.distanceTo(old[i])<.059,kind+' sudden jump '+wrist.distanceTo(old[i]));
          old[i]=wrist;
        }
      }
      cit.dispose();
    }
    detachCabin(car);
  }
});

function setup(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.05,110);
  const vehicles=new Vehicles(scene),draws=new SceneDraws();
  camera.position.set(0,1.3,1);camera.lookAt(0,1,-7);camera.updateMatrixWorld(true);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const crew=draws.seats.crew;
  let frame=10;
  function tick(player,preset='high'){
    vehicles.update(1/60);
    scene.updateMatrixWorld(true);
    crew.prepare(scene,camera,frustum,player,{preset},++frame);
    draws.count=draws.boneCount=0;
    for(const [hull] of crew.active) draws.instance(hull,hull.geometry,hull.material,0,camera.position);
  }
  return {scene,vehicles,draws,crew,tick};
}

test('WebGPU street view keeps the same civilian through the approach, respects the door and releases on removal',()=>{
  const {vehicles,draws,crew,tick}=setup();
  const car=vehicles.add('fabia',0,-77,0);
  car.ai={};car.steer=.21;
  vehicles.focus={x:0,z:0};
  const {carState:st}=car.mesh.userData;
  tick();
  assert.ok(car.mesh.userData.lod.far_ && !crew.active.size);
  car.z=-35;tick();
  assert.ok(!car.mesh.userData.lod.far_ && !crew.active.size);
  car.z=-9;tick();
  const e=crew.active.get(st.body);
  assert.ok(e.own && e.shown && e.rig.cit.avatar.id===whoIs(st.born.dKey).body);
  assert.equal(e.cabin.userData.steering.rotation.z,-car.steer*11);
  assert.equal(draws.instances[28],-3);
  assert.equal(draws.boneCount,32+80*draws.instances[29]);
  assert.ok(!car.mesh.userData.cabin && e.glass.visible);
  draws.instance(e.glass,e.glass.geometry,e.glass.material,0,new T.Vector3());
  assert.equal(draws.instances[STRIDE+27],29);
  attachCabin(car);
  tick({inCar:car,seat:1});
  assert.ok(e.shown && !e.cabin.visible && !e.glass.visible);
  assert.equal(e.rig.wheel,car.mesh.userData.cabin.userData.steering);
  detachCabin(car);
  car.z=-14;tick();assert.ok(e===crew.active.get(st.body));
  car.z=-18;tick();assert.equal(crew.active.size,0);
  assert.equal(e.rig.cit.group.children.length,0);
  car.z=-3;tick();assert.equal(crew.active.size,1);
  car._victim={};tick();assert.equal(crew.active.size,0);
  car._victim=null;setDriver(car,null);tick();assert.equal(crew.active.size,0);
  setDriver(car,undefined);tick();assert.equal(crew.active.size,1);
  vehicles.remove(car);tick();assert.equal(crew.active.size,0);
});

test('the actual driver is reused, the inside camera owns both hands and exit does not retain IK',()=>{
  const {vehicles,crew,tick}=setup(),car=vehicles.add('bmw',0,-4,0);
  const cit=seatedBody(people[0],null,true),seat=seatAnchor(car);
  car.mesh.userData.body.add(cit.group);
  cit.group.position.x=seatX(seat.x);cit.group.position.z=seat.z;
  const player={seat:0,inCar:car,_cit:cit};
  setDriver(car,{cit});
  player.doorAnim={};tick(player);assert.equal(crew.active.size,0);
  player.doorAnim=null;tick(player);
  const [e]=crew.active.values();
  assert.ok(!e.own && e.rig.cit===cit && e.shown);
  attachCabin(car);tick(player);assert.equal(crew.active.size,0);
  detachCabin(car);tick(player);assert.equal(crew.active.size,1);
  player.inCar=null;setDriver(car,null);tick(player);
  assert.equal(crew.active.size,0);
  cit.standPose();cit.pose();
  assert.ok(cit.group.children.length>0 && cit.state.kind==='idle');
  cit.dispose();
});

test('shared panes and capped crew in a queue of forty vehicles',()=>{
  const {vehicles,crew,tick,draws}=setup();
  for(let i=0;i<40;i++){
    const c=vehicles.add('fabia',0,-2-i*.6,0);
    c.ai={};
  }
  for(const [preset,limit] of [['low',2],['high',4],['ultra',5]]) {
    tick(null,preset);
    assert.equal(crew.active.size,limit);
    const geometries=new Set();
    for(const entry of crew.active.values()) geometries.add(entry.glass.geometry);
    assert.equal(geometries.size,1);
    assert.ok(draws.bones.subarray(0,draws.boneCount).every(Number.isFinite));
  }
  draws.seats.dispose();
  assert.equal(crew.active.size,0);
});

test('a shattered window removes its reflection only, shared glass and shot meshes remain intact',()=>{
  const {vehicles}=setup();
  for(const kind of kinds){
    const car=vehicles.add(kind,0,-4,0);
    const g=car.mesh.userData.carState.body.geometry;
    const spec=makeCabinShell(car).userData.spec;
    const orig=glassFor(g,spec);
    assert.ok(orig.count>=2 && orig.spans.every(Number.isFinite),kind);
    const own=g.clone(),{start,end}=own.userData.panes[0];
    for(let i=start;i<end;i++)own.attributes.cpbr.setZ(i,0);
    own.attributes.cpbr.needsUpdate=true;
    const next=glassFor(own,spec);
    assert.ok(next.geo.index.count<orig.geo.index.count,kind);
    assert.equal(next.count,orig.count);
    assert.ok(glassFor(g,spec)===orig && g.attributes.cpbr.getZ(start)>0);
  }
});

test('civilian hands retain their scale and wrap around the rim on centimetre rigs',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {GLTFLoader}=await import('../libs/GLTFLoader.js');
  const {prepareAvatar}=await import('../js/characters/avatars.js');
  for(const id of ['m06','f05']) {
    const bytes=await readFile(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
    const parts=[];
    scene.traverse(mesh=>{
      if(mesh.isSkinnedMesh && !mesh.name.startsWith('far'))
        parts.push({mesh,name:mesh.name.startsWith('near_head')?'head':'body'});
    });
    const av=prepareAvatar({scene,parts,id,sex:id[0],kind:'adult',material:new T.MeshStandardMaterial()});
    const car={kind:id==='m06'?'octavia':'mercedes',color:0};
    const seat=seatAnchor(car),cab=makeCabinShell(car).userData;
    const cit=seatedBody(av,null,true);
    cit.group.position.x=seatX(seat.x);cit.group.position.z=seat.z;
    const rig=new DriverRig(cit,seat,cab.spec);
    let frame=9;
    for(const angle of [0,.25,.62,-.62,-.12,0]) {
      turnWheel(cab,angle);
      rig.update(cab.steering,++frame);
      for(const arm of rig.arms){
        const fingers=[];
        for(let i=0;i<av.rig.n;i++) {
          if(rig.links[i]!==arm.palm)continue;
          const skin=new T.Matrix4().fromArray(cit.parts.cluster.skeleton.boneMatrices,i*16);
          assert.ok(Math.abs(skin.determinant()-1)<.0001,id+' palm scale');
          if(/finger[1-4]/i.test(av.rig.names[i]))
            fingers.push(toCar(rig,new T.Vector3().fromArray(av.rig.worldP,i*3).applyMatrix4(skin)));
        }
        const contact=Math.min(...fingers.map(p=>distanceToRim(cab.steering,p)));
        assert.ok(contact>cab.steering.geometry.userData.grip.tube-.002,id+' finger in wheel '+contact);
        assert.ok(contact<cab.steering.geometry.userData.grip.tube+.011,id+' grip '+contact);
      }
    }
    cit.dispose();
  }
});
