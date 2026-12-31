import { nowMs } from '../worldclock.js';
import { ARMS } from '../armory.js';
import { teamName } from './match-route.js';
import { validSession, playing } from './match-rules.js';
import { MatchChannel } from './match-channel.js';
import { createView } from './match-view.js';

const wrap=yaw=>Math.atan2(Math.sin(yaw),Math.cos(yaw));
const tilt=pitch=>Math.max(-1.4,Math.min(1.4,pitch));

function bindInput(view,c,exit,signal,index) {
  const keys=new Set(),canvas=view.canvas;
  let lockDenied=false;
  const armed=()=>view.game?.players[index]?.armed;
  const on=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal,passive:false});
  const release=()=>{
    keys.clear();
    c.aim=c.held=c.pressed=c.use=c.usePressed=c.reload=false;
    c.tapForward=c.tapSide=c.forward=c.side=0;
    c.changed=true;
  };
  on('blur',release);
  on('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();exit();return;}
    if(e.repeat)return;
    e.preventDefault();
    keys.add(e.code);c.changed=true;
    if(e.code==='KeyE')c.usePressed=true;
    if(e.code==='KeyW'||e.code==='KeyS')c.tapForward=e.code==='KeyW'?1:-1;
    if(e.code==='KeyD'||e.code==='KeyA')c.tapSide=e.code==='KeyD'?1:-1;
    if(!armed())return;
    if(e.code==='KeyR' && playing(c))c.reload=true;
    if(/^(Digit|Numpad)[2-7]$/.test(e.code)) {
      const key=Number(e.code.slice(-1));
      const slots=ARMS.flatMap((g,i)=>g?.key===key&&!g.rocket?[i]:[]);
      if(slots.length)c.slot=slots[(slots.indexOf(c.slot)+1)%slots.length];
    }
  });
  on('keyup',e=>{
    if(keys.delete(e.code))c.changed=true;
    e.stopImmediatePropagation();
  });
  on('mousedown',e=>{
    e.stopImmediatePropagation();
    if(e.target!==canvas)return;
    if(e.button===0 && !c.aim && document.pointerLockElement!==canvas && canvas.requestPointerLock && !lockDenied) {
      const request=canvas.requestPointerLock();
      request?.catch(()=>{lockDenied=true;});
      return;
    }
    if(e.button===0 && playing(c) && armed())c.pressed=c.held=true;
    if(e.button===2)c.aim=true;
    c.changed=true;
  });
  on('mouseup',e=>{
    e.stopImmediatePropagation();
    if(e.button===0)c.held=false;
    if(e.button===2)c.aim=false;
    c.changed=true;
  });
  on('mousemove',e=>{
    e.stopImmediatePropagation();
    if(!c.aim&&document.pointerLockElement!==canvas)return;
    const k=view.equipment.sensitivity*.0024;
    c.yaw=wrap(c.yaw-e.movementX*k);c.pitch=tilt(c.pitch-e.movementY*k);
  });
  on('contextmenu',e=>{e.preventDefault();e.stopImmediatePropagation();});
  on('wheel',e=>{
    e.preventDefault();e.stopImmediatePropagation();
    if(playing(c))view.equipment.switchZoom(e.deltaY);
  });
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)release();},{signal});
  return dt=>{
    if(!playing(c))c.held=c.pressed=c.reload=false;
    c.forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    c.side=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
    c.use=keys.has('KeyE');
    const k=dt*view.equipment.sensitivity*2.15;
    c.yaw=wrap(c.yaw+(keys.has('ArrowLeft')-keys.has('ArrowRight'))*k);
    c.pitch=tilt(c.pitch+(keys.has('ArrowUp')-keys.has('ArrowDown'))*k);
  };
}

const keyOf=s=>JSON.stringify([s.id,s.mode,s.mapId??'dead-dust',s.wins,[...s.players].sort()]);

export function createMatch({net,onExit,clock=nowMs}) {
  let round=null,pending=null;
  const available=s=>validSession(s) && net?.online && s.players.includes(net.uid) &&
    s.players.every(uid=>uid===net.uid || net.remotes.has(uid));
  function release(r) {
    r.controller.abort();
    if(r.view && document.pointerLockElement===r.view.canvas)document.exitPointerLock?.();
    r.root.remove();
    r.view?.dispose();
  }
  function cancelPreparation() {
    if(!pending)return;
    const r=pending;
    pending=null;
    release(r);
  }
  function exit(message='Odchod z arény.',notify=true,failed=false) {
    if(!round)return;
    const r=round;
    round=null;
    r.channel.stop();
    try {
      if(notify && net.online)r.channel.leave();
    } finally {
      release(r);
      if(notify)onExit?.(message,failed);
    }
  }
  function lost(r) {
    if(r===pending)cancelPreparation();
    else if(r===round)exit('Aréna ztratila spojení s grafickým zařízením.',true,true);
  }
  // Prepare the actual canvas behind the city. No input, network clock or
  // match starts until every ticket holder has finished this step.
  async function prepare(session,loading) {
    if(round || !available(session))return false;
    const key=keyOf(session);
    if(pending?.key===key)return pending.ready;
    cancelPreparation();
    const root=document.createElement('div'),controller=new AbortController();
    root.id='anti-match';
    root.style.visibility='hidden';
    root.inert=true;
    document.body.appendChild(root);
    const index=[...session.players].sort().indexOf(net.uid);
    const c={slot:2,phase:'teams',round:1,yaw:-Math.PI/2,pitch:0};
    const joined=session.players.map(uid=>[uid,net.remotes.get(uid)?.state?.joined]);
    const r=pending={controller,root,c,index,key,joined};
    try {
      const view=r.view=createView(root,c,session,index,exit,controller.signal,loading);
      view.onError=()=>lost(r);
      r.ready=Promise.resolve(view.ready).then(ok=>{
        if(pending!==r)return false;
        if(!ok || !view.game || !available(session)) {cancelPreparation();return false;}
        r.prepared=true;
        return true;
      }).catch(error=>{
        if(pending===r){console.error('Anti Strike',error);cancelPreparation();}
        return false;
      });
      return r.ready;
    } catch(error) {
      cancelPreparation();
      console.error('Anti Strike',error);
      return false;
    }
  }
  return {
    get active(){return !!round;},
    get state(){return round?.view.game;},
    get renderer(){return round?.view.renderer;},
    prepare,cancelPreparation,
    preview(progress){if(pending?.prepared)pending.view.preview(progress);},
    enter(session) {
      const r=pending;
      if(round || !r?.prepared || !available(session) || keyOf(session)!==r.key ||
          r.joined.some(([uid,t])=>uid!==net.uid && net.remotes.get(uid)?.state?.joined!==t))return false;
      pending=null;
      try {
        document.exitPointerLock?.();
        r.channel=new MatchChannel(net,session,clock(),r.view.apply,exit);
        r.poll=bindInput(r.view,r.c,exit,r.controller.signal,r.index);
        round=r;
        r.channel.start(clock,()=>{r.poll(0);return r.c;});
        r.view.preview(1);
        r.root.inert=false;
        r.root.style.visibility='';
        return round===r;
      } catch(error) {
        round=null;
        r.channel?.stop?.();
        release(r);
        console.error('Anti Strike',error);
        return false;
      }
    },
    update(dt) {
      if(!round)return;
      const r=round,{view,channel,c,poll}=r,now=clock();
      dt=Math.min(.1,Math.max(0,dt));
      poll(dt);
      channel.update(dt,now,c);
      if(round!==r)return;
      const state=view.game;
      if(state?.phase==='end' && now>=state.until) {
        exit('Konec zápasu. '+teamName(state.mode,0)+' '+state.score[0]+' : '+state.score[1]+' '+teamName(state.mode,1)+'.');
        return;
      }
      try {view.render(dt,now,channel.sample(now));}
      catch(error) {console.error('Anti Strike',error);lost(r);}
    },
    receive(ev){round?.channel.receive(ev,clock());},
    exit,
    dispose(){cancelPreparation();exit('',false);},
  };
}
