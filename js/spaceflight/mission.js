import * as T from 'three';
import { smooth, telemetry } from './profile.js';
import { earth } from './earth.js';
import { coastView } from './coast.js';
import { effects } from './effects.js';
import { cabin } from './cabin.js';
import { flightSound } from './sound.js';
import { flightHud } from './hud.js';

const limit=(v,min,max)=>Math.max(min,Math.min(v,max));
const mix=(a,b,k)=>a+(b-a)*k;
const accessDuration=10;
const countdown=9;

function disposeRoom(scene) {
  scene.traverse(o=>{
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
    if(o.isLight) o.dispose();
  });
}

export function mission(host,site,signal,close) {
  const {scene,sky,renderer}=host;
  const {pad,mission:m,arm,lift,root,vehicle,first,sides,second}=site;
  const room=cabin(m);
  const planet=earth(pad,sky.sunDir);
  const fx=effects(site);
  const space=new T.Scene(), sun=new T.DirectionalLight(0xfff4e3,3.8);
  const fill=new T.HemisphereLight(0xd0e4ff,0x709bdf,1.05);
  space.add(sun,fill);
  const camera=new T.PerspectiveCamera(54,1,.08,3200);
  const local=new T.PerspectiveCamera();
  const keys=new Set();
  let elapsed=0, t=-countdown, phase='lift', view='cabin', manual=false;
  let yaw=0, pitch=0, f=null;
  const floor0=pad.groundY-pad.baseY, top=pad.seatY-pad.baseY;
  const target=new T.Vector3(),offset=new T.Vector3();
  const hud=flightHud(m,signal,action,drag);
  const sound=flightSound(m);

  function switchTo(next) {
    view=next;
    yaw=0;pitch=0;
  }
  function action(code) {
    if(code==='Escape') return close();
    if(code==='KeyH') return hud.toggle();
    if(phase==='lift') return;
    if((code==='Space'||code==='Enter') && phase==='seat') {
      phase='countdown';
    }
    if(code==='KeyC') {
      manual=true;
      switchTo(view==='cabin'?'outside':'cabin');
    }
    if(code==='KeyG' && phase==='orbit') {
      manual=true;
      switchTo(view==='disk'?'outside':'disk');
    }
  }
  function drag(dx,dy) {
    if(phase==='lift') return;
    if(view==='cabin') {
      yaw=limit(yaw-dx*.004,-2.16,2.16);
      pitch=limit(pitch-dy*.004,-1.2,1.12);
    } else {
      yaw-=dx*.005;
      pitch=limit(pitch+dy*.004,-1.2,1.15);
    }
  }
  function advance(dt) {
    elapsed+=dt;
    if(phase==='lift' && elapsed>=accessDuration) phase='seat';
    if(phase!=='lift' && phase!=='seat') {
      const prev=t;
      t+=dt;
      if(t>=0) phase=t<m.orbit?'ascent':'orbit';
      if(!manual && prev< -7.5 && t>=-7.5) switchTo('outside');
      if(!manual && prev<m.orbit+6 && t>=m.orbit+6) switchTo('disk');
    }
    drag(((keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0))*dt*245,
      ((keys.has('ArrowDown')?1:0)-(keys.has('ArrowUp')?1:0))*dt*200);
    f={...telemetry(m,t),phase,mission:m,view};
    f.floor=(top-floor0)*smooth(.28,5.4,elapsed);
    lift.position.y=floor0+f.floor;
    arm.rotation.y=1.48*smooth(-8.8,-5.2,t);
    vehicle.rotation.z=-f.pitch;
    // The local frame follows the ship. Move stages back in their own
    // coordinates only after release so windows and either view stay aligned.
    for(let i=0;i<sides.length;i++) {
      const dt=Math.max(0,t-m.side),s=i===0?-1:1;
      const body=sides[i];
      body.position.set(s*(4.05+dt*2.7),-dt*(2+dt*1.65),dt*.47);
      body.rotation.z=-s*dt*.045;
      body.visible=dt<14;
    }
    const a=Math.max(0,t-m.core),b=Math.max(0,t-m.cutoff);
    first.position.set(-a*.45,-a*(2+a*2.55),-.34*a);
    first.rotation.z=.041*a;first.visible=a<12;
    second.position.set(-b*.8,-b*(1.9+b*.73),.15*b);
    second.rotation.z=.018*b;second.visible=b<20;
    fx.update(f);
    sound.update(f);
  }

  function pose() {
    const aspect=renderer.domElement.width/renderer.domElement.height;
    const seating=phase==='lift';
    const inside=view==='cabin' && !seating;
    const bang=[m.side,m.core,m.cutoff].some(v=>t>=v && t<v+.28);
    const vibration=(bang?.008:0)+f.thrust*(inside?.004:.0016)*(t<m.core?1:.44);
    const shake=vibration*Math.sin(115*t);
    camera.aspect=aspect;
    camera.fov=seating?68:inside?73:view==='disk'?48:54;
    camera.updateProjectionMatrix();
    if(seating) {
      // South side of the tower, around the lift shaft, then east on the arm.
      const across=smooth(5.2,7.23,elapsed), along=smooth(7.08,9.95,elapsed);
      const x=mix(lift.position.x,arm.position.x,across)+(-arm.position.x-2.07)*along;
      const z=lift.position.z*(1-smooth(5.82,7.22,elapsed));
      camera.position.set(x,lift.position.y+1.6+.035*Math.sin(elapsed*13)*across,z);
      camera.lookAt(0,mix(lift.position.y+7,top+1.01,across),2.1*(1-across));
      return;
    }
    if(view==='disk') {
      camera.position.set(0,0,0);
      camera.rotation.set(-Math.PI/2,0,0);
      return;
    }
    if(inside) {
      camera.position.set(.35,top+1.24,0).applyQuaternion(vehicle.quaternion);
      // Roll to a level sightseeing attitude on coast, with the limb
      // visible through the forward port instead of the nadir alone.
      camera.rotation.set(-f.pitch+1.10*smooth(m.cutoff,m.orbit+3,t),-Math.PI/2,0,'YXZ');
      camera.rotateY(yaw);camera.rotateX(pitch+shake);
      room.camera.aspect=aspect;
      room.camera.updateProjectionMatrix();
      room.camera.rotation.set(pitch+shake,yaw,shake*.6,'YXZ');
      room.camera.position.set(shake,Math.sin(t*82)*vibration,0);
      room.update(f);
    } else {
      const high=smooth(2,13,t),orbit=smooth(m.core+3,m.core+11,t),free=smooth(m.cutoff+.5,m.orbit+3,t);
      const ang=yaw+mix(.25,1.18,high)-.94*smooth(22,42,t)+.31*orbit+Math.max(0,t-m.orbit)*.023;
      const angle=limit(pitch+mix(.035,.77,high)-.52*smooth(18,42,t)+.067*orbit+.15*free,-1.44,1.44);
      const launch=smooth(-1.5,3,t)*(1-smooth(8,15,t));
      const radius=mix(mix(102+launch*18,52,orbit),13.3,free)*Math.max(1,.95/aspect);
      target.set(0,31-9*launch+22*orbit+10.9*free,0).applyQuaternion(vehicle.quaternion);
      offset.setFromSphericalCoords(radius,Math.PI/2-angle,ang);
      camera.position.copy(target).add(offset);
      camera.position.y=Math.max(1.7-f.h,camera.position.y);
      camera.lookAt(target);
      camera.rotateZ(shake);
    }
  }

  function render() {
    const disk=view==='disk', interior=phase!=='lift' && view==='cabin';
    const coast=coastView(f.h,f.h+camera.position.y+pad.baseY);
    const k=coast.blend;
    const oldClear=renderer.autoClear, exposure=renderer.toneMappingExposure;
    try {
      // Always use the actual pad and terrain through liftoff. Crossfade
      // only the background, rendering the same vehicle once in front.
      const detached=k>0;
      const parent=detached?space:root;
      if(vehicle.parent!==parent) parent.add(vehicle);
      vehicle.position.y=detached?0:f.h;
      vehicle.visible=!interior;
      renderer.autoClear=true;
      if(planet.prepare(renderer) || k>0) {
        planet.update(f,camera,coast,disk,yaw,pitch);
        // Draw the coast after opaque terrain but before transparent exhaust,
        // vapour and other effects in the local scene.
        const skyScene=k<1?scene:planet.scene;
        if(planet.screen.parent!==skyScene) skyScene.add(planet.screen);
      }
      if(k<1) {
        local.copy(camera);
        local.position.add(root.position);
        local.position.y+=f.h;
        renderer.render(scene,local);
      } else {
        renderer.render(planet.scene,camera);
      }
      renderer.autoClear=false;
      renderer.toneMappingExposure=mix(exposure,1.12,k);
      if(detached && !disk && !interior) {
        sun.position.copy(sky.sun.position).sub(sky.sun.target.position).normalize().lerp(planet.sun,k).multiplyScalar(750);
        sun.intensity=mix(sky.sun.intensity,2.3+1.5*Math.max(0,planet.sun.y),k);
        fill.intensity=mix(sky.hemi.intensity,1.05,k);
        renderer.clearDepth();
        renderer.render(space,camera);
      }
      if(interior) {
        renderer.toneMappingExposure=1.08;
        renderer.clearDepth();
        renderer.render(room.scene,room.camera);
      }
    } finally {
      renderer.autoClear=oldClear;
      renderer.toneMappingExposure=exposure;
    }
  }

  window.addEventListener('blur',()=>keys.clear(),{signal});
  return {
    key(e) {
      if(e.type==='keydown') { keys.add(e.code); action(e.code); }
      else keys.delete(e.code);
    },
    get state(){return f && {...f,yaw,lookPitch:pitch};},
    frame(dt) {
      advance(dt);
      pose();
      render();
      hud.update(f,elapsed,smooth(9.37,9.86,elapsed)*(1-smooth(10,10.48,elapsed)));
    },
    dispose(){
      fx.dispose();sound.dispose();planet.dispose();disposeRoom(room.scene);
      if(vehicle.parent!==root) root.add(vehicle);
      for(const part of [vehicle,first,second,...sides]) {
        part.visible=true;part.position.set(0,0,0);part.rotation.set(0,0,0);
      }
      sides.forEach((s,i)=>s.position.x=i===0?-4.05:4.05);
      arm.rotation.y=0;lift.position.y=floor0;
      renderer.shadowMap.needsUpdate=true;
    },
  };
}
