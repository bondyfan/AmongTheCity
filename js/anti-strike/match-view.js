import * as T from 'three';
import { ARMS, Armory, soundId } from '../armory.js';
import { Hands } from '../handguns.js';
import { Indoor } from '../first-person/indoor.js';
import { makeArms } from '../first-person/arms.js';
import { makeCitizen } from '../citizen.js';
import { baseUid,lookForUid } from '../identity.js';
import { WeaponSounds } from '../shot-sound.js';
import { audioGraph, sfx, warmSounds } from '../audio.js';
import { buildArena } from './match-city.js';
import { cover } from './match-map.js';
import { makeHud } from './match-hud.js';
import { Round } from './match-rules.js';
import { matchGPU,matchFrame } from './match-gpu.js';
import { getSettings } from '../settings.js';
import { flatDeckContacts } from '../groundblob.js';
import { untrackBody } from '../peopleshadows.js';
import { createStaging } from './match-staging.js';
import { explosion } from './match-blast.js';
import { entryFov,eyeHeight } from './hall-camera.js';

function tone(hz,level=.12,time=.11) {
  const graph=audioGraph();
  if(!graph)return;
  const {ctx,master}=graph, t=ctx.currentTime;
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.frequency.value=hz;
  gain.gain.setValueAtTime(.001,t);
  gain.gain.linearRampToValueAtTime(level,t+.006);
  gain.gain.exponentialRampToValueAtTime(.001,t+time);
  osc.connect(gain);gain.connect(master);osc.start(t);osc.stop(t+time);
  osc.onended=()=>{osc.disconnect();gain.disconnect();};
}
function participant(scene,p,i,uid,mode) {
  // Use the same appearance as the visitor in the queue. Only the police
  // lane in Demolition issues a uniform.
  const look=mode==='bomb' && p.team===0
    ?{archetype:'m30',seed:i+457,role:'police',jacket:0x135774,pants:0x313442}
    :{...lookForUid(uid),uid};
  const cit=makeCitizen({...look,height:1.75,indoors:true},{faceDetail:true});
  const group=cit.group;
  group.name='Anti Strike / '+(i+1);
  group.position.set(p.x,0,p.z);
  group.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    // The street culler measures distance from the city camera, 50 km away.
    untrackBody(o);
    o.receiveShadow=true;
  });
  scene.add(group);
  const marker=new T.Mesh(new T.OctahedronGeometry(.13),
    new T.MeshBasicMaterial({color:p.team==null?0xffedb5:p.team?0xff743e:0x48e8ff}));
  marker.position.y=2;group.add(marker);
  const hands=new Hands();
  let phase=0,down=0;
  return {
    team:p.team,
    step(q,dt,reset){
      hands.restore();
      const f=reset?1:1-Math.exp(-dt*20);
      group.position.x+=(q.x-group.position.x)*f;
      group.position.z+=(q.z-group.position.z)*f;
      group.rotation.y=q.yaw;
      phase+=q.speed*dt*1.6;
      if(q.hp) {
        group.visible=marker.visible=true;
        down=0;
        cit.walk(phase,q.speed/6.35,Math.min(1,q.speed/6.35),q.speed);
        if(q.armed)hands.pose({_cit:cit},{...q,gun:ARMS[q.slot],reloadPhase:q.reload,cooldown:0},q.pitch);
        else hands.hide();
      } else {
        marker.visible=false;
        down+=dt;
        hands.hide();
        if(cit.actDur?.('fallDown'))cit.act('fallDown',down,1,'full',.06,true);
        else cit.ragdollPose();
        group.visible=down<1.6;
      }
    },
    dispose(){
      hands.dispose();
      marker.geometry.dispose();marker.material.dispose();cit.dispose();
    },
  };
}

function disposeTree(group) {
  group.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();
  });
}

function bombCase(scene) {
  const root=new T.Group();
  scene.add(root);
  function piece(w,h,d,x,y,z,color) {
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
    m.position.set(x,y,z);root.add(m);return m;
  }
  piece(.64,.22,.46,0,.11,0,0x26373e);
  for (const x of [-.22,.22])piece(.053,.23,.47,x,.115,0,0xff842e);
  const light=piece(.18,.04,.16,0,.23,0,0xfa1414);
  light.material.emissive.setHex(0xff3622);
  return {root,light};
}
const walls={
  traceImpact(o,d,len) {
    const distance=cover(o,d,len);
    if(distance<len)return {distance};
  },
};

export function createView(root,controls,session,index,exit,signal,loading) {
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-label','Anti Strike / 01 Dead Dust');
  root.appendChild(canvas);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(57,1,.028,350);
  const arena=buildArena(scene,session.mode);
  const staging=createStaging(scene,session.mode),releaseContacts=flatDeckContacts(scene);
  const frame=matchFrame(scene,camera,arena);
  const renderer=matchGPU(canvas,frame,signal);
  const roster=[...session.players].sort().map(baseUid);
  const players=[],handGroup=new T.Group(),rig=makeArms(handGroup),indoor=new Indoor();
  scene.add(handGroup);
  const hud=makeHud(root,controls,exit,signal);
  const equipment=new Armory(),sounds=new WeaponSounds(),bomb=bombCase(scene);
  const flash={x:0,y:0,z:0,power:0,range:4,amber:1.28,nx:0,nz:0,offset:0};
  const fire={...flash,range:15};
  scene.userData.fireLights=[flash,fire];
  const tracers=[];
  const blast=explosion(scene);
  let game,elapsed=0,phase=0,countdown,reset,hit=0,hurt=0,pulse=0,lineNo=0,exploded=0,foot=0;
  const resize=()=>{
    const ratio=Math.min(1.35,window.devicePixelRatio || 1),size=frame.renderer.domElement;
    size.width=Math.max(1,Math.round((root.clientWidth || innerWidth)*ratio));
    size.height=Math.max(1,Math.round((root.clientHeight || innerHeight)*ratio));
    camera.aspect=size.width/size.height;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize',resize,{signal});
  warmSounds(['anti_start','anti_plant','anti_police','anti_terror','door_open','explosion_big',
    ...ARMS.filter(g=>g && !g.rocket).map(g=>'atc_'+soundId(g))]);
  function tracer(p,x,y,z,own,landed,now) {
    const k=lineNo++%16;
    if(!tracers[k]) {
      const mesh=new T.Mesh(new T.BoxGeometry(1,1,1),
        new T.MeshBasicMaterial({color:0xffd386,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
      scene.add(mesh);tracers[k]={mesh};
    }
    const tr=tracers[k],m=tr.mesh;
    const start=new T.Vector3(p.x,1.43,p.z);
    if(own && !equipment.scoped) {
      const muzzle=indoor.muzzle(camera);
      if(muzzle)start.copy(muzzle);
    } else start.addScaledVector(new T.Vector3(-Math.sin(p.yaw),0,-Math.cos(p.yaw)),.5);
    const end=new T.Vector3(x,y,z);
    m.position.lerpVectors(start,end,.5);m.lookAt(end);
    m.scale.set(.009,.009,start.distanceTo(end));
    tr.life=.067;
    Object.assign(flash,start,{power:own?2.3:3.1});
    if(own){
      if(landed){hit=now+170;tone(1380,.065,.09);}
    }
  }
  function apply(state,now) {
    const p=state.players[index],prev=game?.players[index];
    const changed=game?.phase!==state.phase;
    if(changed) {
      if(state.phase==='live')sfx('anti_start',.9);
      if(state.phase==='planted'){sfx('anti_plant',.85);pulse=0;}
      if(state.phase==='staging')sfx('door_open',.55);
      if(state.reason) {
        if(state.reason==='blast'){
          sfx('explosion_big',.6);exploded=now;
          const point=state.bomb??game?.bomb;
          if(point)bomb.root.position.set(point.x,0,point.z);
        }
        if(state.winner!==null)sfx(state.winner===0?'anti_police':'anti_terror',.88);
      }
    }
    if(!prev || game.round!==state.round) {
      reset=true;
      controls.yaw=p.yaw;
      controls.pitch=p.pitch;
      controls.slot=p.slot;
      exploded=hit=hurt=foot=0;
      countdown=undefined;
      flash.power=fire.power=0;
      indoor.reset();
      for(const tr of tracers)tr.life=0;
    }
    if(prev && p.hp<prev.hp)hurt=now+370;
    if(prev?.team!==p.team || !prev)rig.dress({look:{jacket:p.team==null?0x778189:p.team?0x923717:0x204363}});
    if(prev?.slot!==p.slot || prev?.armed!==p.armed || reset) {
      sounds.mechanism('cancel');
      equipment.equip(p.armed?p.slot:0);
      if(p.armed)sounds.draw(ARMS[p.slot]);
      else indoor.hideWeapon();
    }
    if(p.reload && !prev?.reload)sounds.mechanism('out',equipment.gun);
    if(p.reload>=.50 && prev?.reload<.50)sounds.mechanism('in',equipment.gun);
    if(p.reload>=.74 && prev?.reload<.74)sounds.mechanism('ready',equipment.gun);
    controls.phase=state.phase;controls.round=state.round;
    game={...state,mode:session.mode};
    for(const [who,slot,x,y,z,landed] of game.effects) {
      const q=game.players[who];
      const dx=q.x-p.x,dz=q.z-p.z,c=Math.cos(controls.yaw),s=Math.sin(controls.yaw);
      sounds.arena(ARMS[slot],dx*c-dz*s,0,dx*s+dz*c,{x:q.x,y:1.55,z:q.z},cover,controls.yaw);
      tracer(q,x,y,z,who===index,landed,now);
      if(who===index)equipment.cooldown=ARMS[slot].interval;
    }
  }
  function render(dt,now,samples) {
    if(!game || signal.aborted || (renderer.frames && document.hidden))return;
    elapsed+=dt;
    const p=game.players[index],pose=samples?.[index]??p,f=reset?1:1-Math.exp(-dt*24);
    const a=equipment;
    a.zoom+=(p.zoom-a.zoom)*f;
    a.draw=p.draw;
    a.reload=p.reload?(1-p.reload)*a.gun.reload:0;
    a.kick=p.kick;
    const cycle=(a.gun?.interval??0)*.69;
    if((a.gun?.bolt||a.gun?.pump)&&!a.reload && a.cooldown>cycle && a.cooldown-dt<=cycle)
      sounds.mechanism('cycle',a.gun);
    a.cooldown=Math.max(0,a.cooldown-dt);
    // MatchMotion has already smoothed a predicted local pose. A second
    // filter here would introduce input lag and cut corners at the gates.
    const blend=samples?.[index]?1:f;
    camera.position.x+=(pose.x-camera.position.x)*blend;
    camera.position.z+=(pose.z-camera.position.z)*blend;
    camera.position.y+=((p.hp?eyeHeight:.45)-camera.position.y)*f;
    camera.rotation.set(controls.pitch+a.kick,controls.yaw,0,'YXZ');
    camera.fov=p.armed?a.fov:entryFov;
    camera.updateProjectionMatrix();
    arena.step(game.phase,elapsed,dt);
    staging.step(game,index,dt,now);
    game.players.forEach((q,i)=>{
      if(i===index)return;
      if(!players[i] || players[i].team!==q.team) {
        players[i]?.dispose();
        players[i]=participant(scene,q,i,roster[i],session.mode);
      }
      const sample=samples?.[i];
      players[i].step(sample?{...q,...sample}:q,dt,reset||!!sample);
    });
    reset=false;
    phase+=dt*pose.speed*1.6;
    handGroup.visible=p.armed && !!p.hp && !a.scoped;
    if(handGroup.visible)indoor.step(handGroup,rig.arms,dt,elapsed,{speed:pose.speed,walkT:phase},camera,walls,{stance:false,block:false},a);
    if(pose.speed>.3&&p.hp && now>foot) {
      foot=now+(pose.speed>4?290:430);
      tone(104,.065,.08);
    }
    flash.power*=Math.exp(-dt*32);
    for(const tr of tracers) {
      tr.mesh.visible=tr.life>0;
      tr.mesh.material.opacity=Math.max(0,tr.life/.067);
      tr.life-=dt;
    }
    bomb.root.visible=!!game.bomb;
    if(game.bomb) {
      const {x,z}=game.bomb;
      bomb.root.position.set(x,0,z);
      if(game.phase==='planted' && now>=pulse){
        pulse=now+Math.max(125,(game.until-now)*.035);
        tone(970,.105,.085);bomb.light.material.emissiveIntensity=6;
      }
      bomb.light.material.emissiveIntensity*=Math.exp(-dt*9);
    }
    blast(exploded?(now-exploded)/1000:-1,bomb.root.position,camera,fire,!renderer.frames);
    if(game.phase==='count') {
      const sec=Math.ceil((game.until-now)/1000);
      if(countdown!==sec){tone(680,.14,.12);countdown=sec;}
    }
    hud(game,index,now,a,hit,hurt,document.pointerLockElement===canvas);
    frame.settings.colorGrading=getSettings().colorGrading;
    renderer.render();
  }
  const now=performance.now();
  apply(new Round(session,now).snapshot(1),now);
  let disposed=false;
  const ready=renderer.prepare(()=>render(0,performance.now()),loading);
  return {
    canvas,renderer,ready,apply,render,equipment,get game(){return game;},
    set onError(handler){renderer.onError=handler;},
    preview(progress) {
      // The sweep reaches the player's feet and climbs up the gates. Blend
      // a narrow band to avoid double façades. The HUD stays hidden.
      const mix=T.MathUtils.smoothstep(progress,.855,.995);
      const edge=100-mix*121;
      canvas.style.visibility=mix>0?'visible':'';
      canvas.style.maskImage=mix>0 && mix<1
        ?'linear-gradient(transparent '+edge+'%, black '+(edge+21)+'%)':'';
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      renderer.dispose();
      releaseContacts();
      staging.dispose();
      sounds.mechanism('cancel');
      for(const player of players)player?.dispose();
      indoor.hideWeapon();
      for(const model of indoor.models)if(model)disposeTree(model.root);
      arena.dispose();
      disposeTree(scene);
      scene.clear();
    },
  };
}
