import { makeCitizen } from '../../citizen.js';
import { startFall } from '../../npc-impact.js';
import { rigidFall } from '../../pedestrian-impact.js';
import { pose, getUpPose, snapshot } from '../../bodymoves.js';
import { riseCurve, feetFor } from '../../ejection.js';
import { sfxAt } from '../../audio.js';

// This local passer-by has no slot in the street schedule or combat registry.
// Only his own balance is at stake. Start the solver from his displayed pose.
export function keeper(root, world, at, target) {
  const cit = makeCitizen({avatar:'m10',archetype:'m30',seed:2612},{faceDetail:true});
  const mesh = cit.group, p = mesh.position;
  mesh.name = 'welcome-keeper';
  p.set(at.x,world.walkY(at.x,at.z),at.z);
  mesh.rotation.y = Math.atan2(p.x-target.x,p.z-target.z);
  root.add(mesh);
  let stride = 0;

  function face(point, dt) {
    const d = Math.atan2(p.x-point.x,p.z-point.z)-mesh.rotation.y;
    mesh.rotation.y += Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*9);
  }

  function chase(point,dt) {
    face(point,dt);
    const dx = point.x-p.x, dz = point.z-p.z;
    const distance = Math.hypot(dx,dz), speed = Math.min(3.35,Math.max(0,distance-.32)/dt);
    if (speed) {
      p.x += dx/distance*speed*dt;
      p.z += dz/distance*speed*dt;
      world.collide(p,.32,{interior:true,aboveY:p.y+.3});
      p.y = world.walkY(p.x,p.z);
      stride += 1.6*speed*dt;
    }
    cit.walk(stride,Math.min(1,speed/1.4),speed>2.5?1:0,speed);
  }

  function pass(t) {
    cit.standPose();
    const wind = Math.sin(Math.PI*Math.min(1,t/.38));
    const swing = Math.sin(Math.PI*Math.max(0,Math.min(1,(t-.25)/.53)));
    pose(cit.parts,{lrx:-.32*wind+.74*swing,kr:-.66*wind-.16*swing,alx:.53*swing,
      arx:-.4*swing,arz:.34*swing,alz:-.39*swing,tx:-.14*swing,hx:-.28});
  }

  function wave(t) {
    cit.walk(stride,0,0,0);
    const weight = Math.max(0,Math.min(1,t*5,(1.8-t)*4));
    if (!cit.act?.('wave',t,weight,'upper')) {
      pose(cit.parts,{arz:2.55+.28*Math.sin(t*13),er:.65},weight);
    }
  }

  function receive(point, gap, dt) {
    face(point,dt);
    cit.standPose();
    // Plant the left foot and open the right instep, arms out for balance.
    pose(cit.parts,{tx:-.26,tz:.12,hx:-.32,alx:.38,arx:.25,alz:-1.12,arz:1.04,
      el:.35,er:.48,lrx:.86,kr:-.66,lrz:.24,fr:.2},(2.6-gap)/1.95);
  }

  // The foot catches the ball. His lunge and the last part of the pass
  // determine which way he topples, including on the lightweight figure.
  function stumble(ball) {
    const dx = p.x-ball.p.x, dz = p.z-ball.p.z;
    const k = Math.min(2.6,.38*ball.speed)/Math.max(.05,Math.hypot(dx,dz));
    const blow = {vx:k*dx-1.1,vz:k*dz+.35,vy:.45};
    cit.actStop?.();
    const floor = p.y;
    const solve = startFall({cit},blow,world,floor);
    let fall = solve;
    if (!fall) {
      cit.ragdollPose();
      fall = rigidFall({mesh,x:p.x,z:p.z},blow,(x,z)=>world.walkY(x,z),.16);
    }
    let time = 0, rise = 0, down = false, lay;
    const duration = cit.actDur?.('getUp') || 0;
    return dt => {
      if (!down) {
        time += dt;
        if (time >= .55 && time-dt < .55) sfxAt('jump_land',.48,p.x,p.z,20,0,.78);
        if (!fall(dt) && time < 4.5) return false;
        const joints = solve && cit.joints();
        const yaw = joints ? Math.atan2(joints.head.x-joints.hips.x,joints.head.z-joints.hips.z)
          : Math.atan2(blow.vx,blow.vz);
        cit.releaseFall?.();
        mesh.rotation.set(0,yaw,0,'YXZ');
        p.y = world.walkY(p.x,p.z);
        lay = {x:p.x,z:p.z,hip:.88,yaw,roll:0,ground:p.y,pose:snapshot(cit.parts)};
        down = true;
      }
      rise += dt;
      if (rise < duration) {
        cit.act('getUp',rise,1,'full',.1);
        return false;
      }
      if (!duration && rise < 1.6) {
        const f = rise/1.6, curve = riseCurve(f,true);
        lay.pitch = mesh.rotation.x = curve.pitch;
        lay.y = lay.ground+.16+(lay.hip-.16)*curve.h;
        feetFor(lay,p);
        getUpPose(cit.parts,f,true,lay.pose);
        return false;
      }
      p.set(lay.x,lay.ground,lay.z);
      mesh.rotation.x = 0;
      cit.actStop?.();
      cit.standPose();
      return true;
    };
  }

  return {p,cit,pass,face,wave,receive,chase,stumble,dispose:cit.dispose};
}
