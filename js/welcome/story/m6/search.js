import * as T from 'three';
import { makeCitizen } from '../../../citizen.js';
import { fitPatrol } from '../../../police-surface.js';
import { Searchlight } from '../../../police-searchlight.js';
import { setDoor, setDriver, setPassenger } from '../../../cardoor.js';
import { sfxOr } from '../../../audio.js';
import { clamp, offset } from './route.js';
import { rearWindow } from './window.js';

const ease = t => clamp(t)**2*(3-2*clamp(t));
const mix = (a,b,t) => a+(b-a)*t;
const axis = new T.Vector3(0,1,0);

// The WebGPU projector clips everything closer than 1.3 m. Put its
// optical centre inside the reflector's virtual extension, so the first
// lit surface can be only 10 cm beyond the physical lens. No beam mesh.
const focalOffset=1.2;
function torch(scene, hand) {
  const grip=new T.Mesh(new T.CylinderGeometry(.032,.023,.20,10),
    new T.MeshStandardMaterial({color:0x20232b,metalness:.45,roughness:.36}));
  const lens=new T.Mesh(new T.CylinderGeometry(.027,.027,.014,12),
    new T.MeshBasicMaterial({color:0xe9f7ff}));
  const focus=new T.Object3D();
  grip.name='M6 · baterka';
  lens.position.y=.106;
  focus.position.y=lens.position.y-focalOffset;
  grip.add(lens,focus);
  scene.add(grip);
  const light=new Searchlight(scene,focus);
  const dir=new T.Vector3(), aim=new T.Vector3();
  return {
    aim(target,dt) {
      grip.visible=!!target;
      if (!target) return light.off();
      hand.getWorldPosition(grip.position);
      if (!light.visible) aim.copy(target);
      else aim.lerp(target,1-Math.exp(-dt*12));
      dir.subVectors(aim,grip.position);
      const length=dir.length()-lens.position.y;
      dir.normalize();
      grip.quaternion.setFromUnitVectors(axis,dir);
      // Hand and shadow camera share the same damped target. The projector
      // has a soft radial edge. Its flux falls as the footprint spreads.
      light.point(aim,dt,3.8/(.38+length*length),true);
      light.axis.copy(dir);
      light.scale.set(.055+.27*length,focalOffset+length,.055+.27*length);
      light.reach=focalOffset+Math.min(3.1,length+.86);
    },
    dispose() {
      light.dispose();
      for (const mesh of [grip,lens]) {
        mesh.removeFromParent();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
    },
  };
}

function officer(ctx,car,unit,i) {
  const side=i ? 1 : -1;
  const body=makeCitizen({uid:i?'welcome-patrol-2':'welcome-patrol-1',archetype:'m30',role:'police'});
  let uniform, flash;
  function dispose() {
    flash?.dispose();
    uniform?.dispose();
    body.dispose();
  }
  try {
    uniform=fitPatrol(body);
    uniform?.assign(unit);
    flash=torch(ctx.scene,body.parts.handR);
    flash.aim(null);
    body.group.name='M6 · policista '+(i+1);
    ctx.scene.add(body.group);
    body.group.visible=false;
  } catch (e) { dispose(); throw e; }

  const target=new T.Vector3(), last=new T.Vector3();
  let stride=i, wasVisible=false, opened=false, shut=false;
  function animate(seconds,run,dt) {
    // The Octavia can display one open door at a time. Stagger the
    // dismounts so the driver's latch falls before the passenger reaches out.
    const t=seconds-i*1.24;
    if (t<0) return;
    if (!opened) {
      opened=true;
      sfxOr('car_door_open','door_open',.4,.94);
      if (i) setPassenger(unit,null);
      else setDriver(unit,null);
    }
    if (!shut) {
      const k=ease(t/.32)*(1-ease((t-.86)/.32));
      setDoor(unit,i,k);
      if (t>=1.18) {
        shut=true;
        sfxOr('car_door_slam','door_close',.43,.93);
      }
    }
    const step=ease((t-.18)/.67);
    if (!step) return;
    const walk=clamp((t-1.11)/2.95);
    // Keep the near officer behind the open leaf, the other at the rear
    // window. They cross the road at different ends of the car on the run.
    const flee=Math.max(0,run-(i?.57:0));
    const ahead=clamp(flee/.92), away=Math.max(0,flee-.92);
    const flank=side*mix(.47,1.8,step)+side*walk*(i?.19:.12);
    const lateral=flank+away*(i?4.7:5.25);
    const back=mix(9.03,i?.94:.21,walk)+(i?2:-4.65)*ahead+away*(i?1.25:-.88);
    const p=offset(car,lateral,back);
    const root=body.group;
    root.visible=flee<4.2;
    if (!root.visible) { flash.aim(null); return; }
    root.position.set(p.x,ctx.world.walkY(p.x,p.z),p.z);
    const metres=wasVisible ? last.distanceTo(root.position) : 0;
    last.copy(root.position);
    wasVisible=true;
    stride+=metres*1.6;
    const speed=Math.min(6,metres/Math.max(.001,dt));
    const inspect=ease((walk-.76)/.24)*(1-ease(flee/.22));
    const scan=.5+.5*Math.sin(2.28*t+i);
    // Through the open door, sweep the wheel and the driver's cushion.
    // Across the glass, skim above the sill to the rear backrest.
    const seat=i ? offset(car,.36-.68*scan,1.29+.09*scan)
      : offset(car,-.36+.14*scan,-.38+.58*scan);
    const eyes=Math.atan2(p.x-seat.x,p.z-seat.z);
    const along=car.heading+(i ? Math.PI : 0);
    const heading=car.heading+Math.atan2(Math.sin(eyes-car.heading),Math.cos(eyes-car.heading))*ease((walk-.76)/.24);
    const forest=car.heading-1.5+(i?2*Math.PI:0);
    root.rotation.y=mix(mix(heading,along,ease(flee/.22)),forest,ease((flee-.71)/.42));
    if (step<1) body.sitPose(1-step);
    else {
      body.walk(stride,Math.min(1.25,speed/1.45),clamp((speed-2.4)/2),speed);
      body.aimPose(.94*inspect,-.23+.065*scan);
    }
    if (inspect>.4) flash.aim(target.set(seat.x,car.y+(i?.88+.17*scan:.82-.37*scan),seat.z),dt);
    else flash.aim(null);
  }
  return {animate,dispose};
}

export function inspection(ctx,car,unit) {
  const crew=[];
  const restoreWindow=rearWindow(car);
  function dispose() {
    restoreWindow?.();
    for (const actor of crew.splice(0)) actor.dispose();
  }
  try {
    for (let i=0;i<2;i++) crew.push(officer(ctx,car,unit,i));
  } catch (e) { dispose(); throw e; }
  let elapsed=0, run=0, beat=0;
  return {
    advance(dt,speech) {
      elapsed+=dt;
      if (beat===0 && elapsed>=3.65) {
        speech.play('empty','back');
        beat=1;
      } else if (beat===1 && elapsed>=9.3 && speech.idle) {
        speech.play('woods','right');
        beat=2;
      }
      if (beat===2) run+=dt;
      for (const actor of crew) actor.animate(elapsed,run,dt);
      return run>4.8 && speech.idle;
    },
    get time(){ return elapsed; },
    get run(){ return run; },
    dispose,
  };
}
