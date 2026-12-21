import { nowMs } from '../worldclock.js';
import { ARMS } from '../armory.js';
import { validSession } from './match-rules.js';
import { MatchChannel } from './match-channel.js';
import { createView } from './match-view.js';

const wrap=yaw=>Math.atan2(Math.sin(yaw),Math.cos(yaw));
const tilt=pitch=>Math.max(-1.4,Math.min(1.4,pitch));

function bindInput(view,c,exit,signal) {
  const keys=new Set(),canvas=view.canvas;
  let lockDenied=false;
  const on=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal,passive:false});
  const release=()=>{
    keys.clear();
    c.aim=c.held=c.pressed=c.use=c.reload=false;
    c.changed=true;
  };
  on('blur',release);
  on('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();exit();return;}
    if(e.repeat)return;
    if(c.phase==='teams') {
      if(e.code==='Digit1'||e.code==='Digit2') {
        c.team=Number(e.code.slice(-1))-1;c.changed=true;
      }
      return;
    }
    e.preventDefault();
    keys.add(e.code);c.changed=true;
    if(e.code==='KeyR')c.reload=true;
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
    if(e.target!==canvas || c.phase==='teams')return;
    if(document.pointerLockElement!==canvas && canvas.requestPointerLock && !lockDenied) {
      const request=canvas.requestPointerLock();
      request?.catch(()=>{lockDenied=true;});
      if(e.button===0 && !c.aim)return;
    }
    if(e.button===0)c.pressed=c.held=true;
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
    if(c.phase==='teams' || (!c.aim&&document.pointerLockElement!==canvas))return;
    const k=view.equipment.sensitivity*.0024;
    c.yaw=wrap(c.yaw-e.movementX*k);c.pitch=tilt(c.pitch-e.movementY*k);
  });
  on('contextmenu',e=>{e.preventDefault();e.stopImmediatePropagation();});
  on('wheel',e=>{
    e.preventDefault();e.stopImmediatePropagation();
    view.equipment.switchZoom(e.deltaY);
  });
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)release();},{signal});
  return dt=>{
    c.forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    c.side=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
    c.use=keys.has('KeyE');
    const k=dt*view.equipment.sensitivity*2.15;
    c.yaw=wrap(c.yaw+(keys.has('ArrowLeft')-keys.has('ArrowRight'))*k);
    c.pitch=tilt(c.pitch+(keys.has('ArrowUp')-keys.has('ArrowDown'))*k);
  };
}

export function createMatch({net,onExit,clock=nowMs}) {
  let round=null;
  function exit(message='Odchod z arény.',notify=true) {
    if(!round)return;
    const {view,controller,root,channel}=round;
    round=null;
    if(notify && net.online)channel.leave();
    controller.abort();
    if(document.pointerLockElement===view.canvas)document.exitPointerLock?.();
    view.dispose();
    root.remove();
    if(notify)onExit?.(message);
  }
  return {
    get active(){return !!round;},
    get state(){return round?.view.game;},
    enter(session) {
      if(round || !validSession(session) || !net?.online || !session.players.includes(net.uid) ||
        session.players.some(uid=>uid!==net.uid && !net.remotes.has(uid)))return false;
      const root=document.createElement('div'),controller=new AbortController();
      root.id='anti-match';
      document.exitPointerLock?.();
      document.body.appendChild(root);
      let view;
      try {
        const c={slot:2,phase:'teams',round:1,yaw:Math.PI,pitch:0,team:null};
        const index=[...session.players].sort().indexOf(net.uid);
        view=createView(root,c,session,index,exit,controller.signal);
        const channel=new MatchChannel(net,session,clock(),view.apply,exit);
        const poll=bindInput(view,c,exit,controller.signal);
        round={view,controller,root,channel,c,poll};
        return true;
      } catch(error) {
        controller.abort();
        root.remove();
        view?.dispose();
        console.error('Anti Strike',error);
        return false;
      }
    },
    update(dt) {
      if(!round)return;
      const {view,channel,c,poll}=round,now=clock();
      dt=Math.min(.1,Math.max(0,dt));
      poll(dt);
      channel.update(dt,now,c);
      if(!round)return;
      const state=view.game;
      if(state?.phase==='end' && now>=state.until) {
        exit('Konec zápasu. Policie '+state.score[0]+' : '+state.score[1]+' Teroristé.');
        return;
      }
      view.render(dt,now);
    },
    receive(ev){round?.channel.receive(ev,clock());},
    exit,
    dispose(){exit('',false);},
  };
}
