import * as T from 'three';
import { FINISH, distance } from '../../server-city/races/course.js';
import { contactFloor } from '../characters/ground-probe.js';
import { hullContains } from '../carhull.js';
import { setDriver } from '../cardoor.js';
import { actor } from '../welcome/film/arrival/actor.js';
import { GATE_ROWS } from './start-crowd.js';
import { CAST } from './start-kit.js';
import { handover } from './organizer-handover.js';
import { celebrationSound, clapPeriod, reaction, SPEAK, PASS } from './organizer-audio.js';
import { kc } from '../prices.js';

const ease=T.MathUtils.smoothstep;
const STOP=1.72, EXIT=SPEAK-.28;
const heading=-.83;
const c=Math.cos(heading), s=Math.sin(heading);

function audience(group,place,reduced,obstacles) {
  // The starter owns its baked rows for subsequent retries. Match its cast
  // and positions but give the finish independent joint and hand control.
  const fans=[];
  // Soft ground contacts on low quality too. A single shared draw for all
  // stationary feet. Keep it independent of the starter's lifetime.
  const patch=new T.CircleGeometry(.43,14).rotateX(-Math.PI/2);
  const alpha=new Float32Array(patch.attributes.position.count*4);
  alpha[3]=.53;
  patch.setAttribute('color',new T.BufferAttribute(alpha,4));
  const shade=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false});
  const shadows=new T.InstancedMesh(patch,shade,30);
  const transform=new T.Matrix4().makeScale(1,1,.75);
  group.add(shadows);
  function dispose() {
    for (const fan of fans) fan.dispose();
    shadows.removeFromParent();
    shadows.dispose();
    shade.dispose();
    patch.dispose();
  }
  try {
    for (let row=0;row<3;row++) for (let i=0;i<10;i++) {
      const [x,f]=GATE_ROWS[row](i);
      const a=FINISH.x+c*x-s*f, b=FINISH.z-s*x-c*f;
      if (obstacles.some(car=>hullContains(car,a,b,.56))) continue;
      // The organizer is speaking in the foreground. Do not put him in
      // the audience in the reverse angle as well.
      const id=CAST[row][i]==='m10' ? ['m03','f04','m09'][row] : CAST[row][i];
      const fan=actor(id,520+fans.length,{bag:null,hat:null},row===0 && i<5);
      fans.push(fan);
      place(fan.group.position,x,-f);
      group.add(fan.group);
      shadows.setMatrixAt(fans.length-1,transform.setPosition(fan.group.position));
    }
    shadows.count=fans.length;
  } catch (error) {
    dispose();
    throw error;
  }
  function update(t,car) {
    for (let i=0;i<fans.length;i++) {
      const fan=fans[i], j=fan.J;
      const pos=fan.group.position;
      const rush=ease(t,reaction(i),reaction(i)+.51);
      const turn=ease(t,1.8+reaction(i),3.16+reaction(i));
      const x=T.MathUtils.lerp(car.x,-1.88,turn);
      const z=T.MathUtils.lerp(car.z,-.69,turn);
      const old=Math.atan2(pos.x,pos.z-8), yaw=Math.atan2(pos.x-x,pos.z-z);
      const delta=Math.atan2(Math.sin(yaw-old),Math.cos(yaw-old));
      fan.group.rotation.y=old+delta*rush*.83;
      const beat=(t-reaction(i))/clapPeriod(i);
      const wave=Math.sin(4.5*t+1.79*i);
      const lean=(reduced ? .3 : 1)*rush;
      const high=1.03+.13*(i%3)+.09*wave;
      j.head.rotation.set(-.04-.08*wave*lean,delta*(1-.83*rush),-.064*wave);
      j.torso.rotation.set(-.09+.11*wave*lean,.047*wave,.075*wave*lean);
      j.legR.rotation.z=.12;
      j.legL.rotation.z=-.1;
      if (i%5===1 || i%7===5) {
        j.armR.rotation.set(1.47+lean*(1.15+.33*wave),0,.46+.32*wave);
        j.armL.rotation.set(.64+lean*(1.23-.43*wave),0,-.52);
        j.elbowL.rotation.x=.64;
        j.elbowR.rotation.x=.5+.4*wave;
      } else {
        const part=Math.abs(Math.sin(Math.PI*beat))*(reduced ? .18 : .49)*rush;
        j.armL.rotation.set(high,0,.158-part);
        j.armR.rotation.set(high,0,-.158+part);
        j.elbowL.rotation.set(1.13,0,.296);
        j.elbowR.rotation.set(1.13,0,-.296);
      }
      fan.sync?.(.1);
    }
  }
  return {update,dispose};
}

export function ceremony({scene,world,playerCar,rivalCar,result,reduced,caption}) {
  const root=new T.Group();
  root.name='dubina-ceremony';
  root.position.set(FINISH.x,world.walkY(FINISH.x,FINISH.z),FINISH.z);
  root.rotation.y=heading;
  root.userData.worldSpaceContacts=true;
  const place=(point,x,z)=>{
    const a=FINISH.x+c*x+s*z, b=FINISH.z-s*x+c*z;
    const floor=contactFloor(world,a,b,world.walkY(a,b));
    point.set(x,floor-root.position.y+.012,z);
  };
  const gate=scene.getObjectByName('dubina-finish'), crowd=scene.getObjectByName('dubina-fans');
  const previous=[gate?.visible,crowd?.visible];
  const cars=[playerCar,rivalCar].filter(car=>car?.mesh).map(car=>({
    car,mesh:car.mesh,position:car.mesh.position.clone(),quaternion:car.mesh.quaternion.clone(),
    visible:car.mesh.visible, driver:car.mesh.userData.carState?.driver,
    seated:car.seats?.[0]?.mesh, shown:car.seats?.[0]?.mesh?.visible,
    parked:new T.Vector3(), empty:false,
  }));
  const sound=celebrationSound(result.stake>0);
  const mark=new T.Group();
  mark.visible=false;
  root.add(mark);
  const aim=new T.Vector3(), eye=new T.Vector3(), focus=new T.Vector3();
  const saved=new T.Quaternion();
  let time=0, fans, meeting, finished=false;
  function dispose() {
    sound.stop();
    root.removeFromParent();
    fans?.dispose();
    meeting?.dispose();
    if (gate) gate.visible=previous[0];
    if (crowd) crowd.visible=previous[1];
    for (const {car,mesh,visible,position,quaternion,seated,shown,driver,empty} of cars) {
      // A death can detach the real driver while the stand-in is on screen.
      if (!seated || car.seats?.[0]?.mesh===seated) {
        if (empty) setDriver(car,driver);
        if (seated) seated.visible=shown;
      }
      mesh.visible=visible;
      mesh.position.copy(position);
      mesh.quaternion.copy(quaternion);
    }
  }
  function positionCars() {
    // Animate only the render transforms after lockFinish. The intersection,
    // rule result, driver, positions used by physics and save stay untouched.
    const roll=1-(1-Math.min(1,time/STOP))**2;
    for (const item of cars) {
      const {mesh,car,parked,seated}=item;
      const ours=car===playerCar;
      if (time>=STOP) {
        // Park during the spectator insert. Keep the driver seated until
        // the cut to the handover, including on a slow frame or a skip.
        // Leave the actual BMW offscreen if it never reached this street.
        mesh.visible=ours || distance(car.x,car.z)<32;
        if (!mesh.visible) continue;
        if (!item.placed) {
          place(parked,ours ? .21 : 2.85,ours ? .72 : 1.24);
          parked.y-=.012;
          root.localToWorld(parked);
          item.placed=true;
        }
        mesh.position.copy(parked);
        mesh.rotation.set(0,heading,0);
        if (time>=EXIT && !item.empty) {
          setDriver(car,null);
          item.empty=true;
        }
        if (item.empty && seated) seated.visible=false;
      } else {
        const travel=ours ? 7.25 : 4.65;
        const x=car.x-Math.sin(car.heading)*travel*roll;
        const z=car.z-Math.cos(car.heading)*travel*roll;
        mesh.position.set(x,world.surfaceY(x,z).y,z);
      }
      if (ours) root.worldToLocal(focus.copy(mesh.position));
    }
  }
  function stage() {
    const lips=sound.step(time);
    mark.visible=time>=EXIT;
    if (gate) gate.visible=!mark.visible;
    if (crowd) crowd.visible=false;
    positionCars();
    fans.update(time,focus);
    if (mark.visible) meeting.animate(time,lips);
    const t=time-SPEAK;
    caption(t<0 ? '' : t<2.23 ? 'Pořadatel: Dobře, beru. Vyhráls.' :
      !result.stake ? 'Pořadatel: Dobrá jízda!' :
      t<4.24 ? 'Pořadatel: Tady máš, co jsem slíbil.' : 'Výhra +'+kc(result.delta));
  }
  try {
    scene.add(root);
    root.updateMatrixWorld();
    fans=audience(root,place,reduced,world.carHulls?.(FINISH) ?? []);
    meeting=handover(mark,place,playerCar,result.stake);
    stage();
  } catch (error) {
    dispose();
    throw error;
  }
  function compose(view,exit) {
    positionCars();
    const t=time, move=reduced ? 0 : 1;
    const narrow=T.MathUtils.clamp((1.22-view.aspect)/.8,0,1);
    const high=meeting.height;
    if (t<1.53) {
      const u=ease(t,0,1.62)*move;
      eye.set(2.62+u,1.07+.45*u,-3.3-2.8*narrow);
      aim.set(focus.x*.82,1.07+.24*u,focus.z-.18);
    } else if (t<EXIT) {
      const u=ease(t,1.53,EXIT)*move;
      eye.set(-1.9+.55*narrow,1.11+.18*u,1.06+u);
      aim.set(-3.48,1.32,3.54+.62*u);
    } else if (t<SPEAK+2.25 || !result.stake) {
      const u=ease(t,EXIT,SPEAK+2.25)*move;
      eye.set(-2.41-.19*narrow,meeting.eye-.12,-.09-.25*u);
      aim.set(-1.91,meeting.eye-.159,-1.34);
    } else if (t<PASS+.87) {
      const u=ease(t,PASS-1.43,PASS+.87)*move;
      eye.set(-2.97-.48*narrow+.2*u,high+1.36,-.9+.47*u);
      aim.set(-2.01,high+1.02+.15*Math.sin(Math.PI*u),-.87+.34*u);
    } else {
      eye.set(-3.55-1.11*narrow,high+1.52,-.22);
      aim.set(-1.88,high+1.32,-.69);
    }
    view.position.copy(root.localToWorld(eye));
    view.lookAt(root.localToWorld(aim));
    if (exit>0) {
      const u=ease(exit,0,1);
      saved.copy(view.quaternion);
      view.position.lerp(eye.set(FINISH.x-7.4,root.position.y+11.5,FINISH.z+.38),u);
      view.lookAt(aim.set(FINISH.x,root.position.y+1.18,FINISH.z));
      view.quaternion.slerp(saved,1-u);
    }
    view.updateMatrixWorld();
  }
  return {
    update(dt) {
      time+=dt;
      stage();
      return time>=(result.stake ? 8.31 : 6.78);
    },
    finish() {
      if (finished) return;
      finished=true;
      sound.stop();
      time=8.32;
      stage();
    },
    compose,dispose,
  };
}
