import { ARMS, Armory } from '../armory.js';
import { sites, ray, move } from './match-map.js';
import { atBase, atRack, bases, gateX, laneZ, preparing, spawn, capacity, occupied } from './match-route.js';
export { atBase };

export const phases=['teams','staging','count','live','planted','result','end'];
export const reasons=['time','eliminated','defused','blast','draw'];
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const round=n=>Math.round(n*1000)/1000;
const validSlot=n=>Number.isInteger(n) && !!ARMS[n] && !ARMS[n].rocket;
const neutral=()=>({forward:0,side:0,aim:false,held:false,pressed:false,use:false,reload:false});
export function action(game,p) {
  if (!p.hp || game.mode!=='bomb') return;
  if (game.phase==='planted' && p.team===0 && dist(game.bomb,p)<=2.35)
    return {name:'Zneškodnit',duration:4};
  if (game.phase==='live' && p.team===1) {
    const site=sites.find(s=>dist(s,p)<=3.35);
    if (site) return {name:'Položit bombu',duration:2.5,site};
  }
}
export function stride(input,yaw,dt) {
  const {forward,side}=input;
  const speed=(input.aim ? 3.1 : 6.35)*dt/Math.max(1,Math.hypot(side,forward));
  return [(side*Math.cos(yaw)-forward*Math.sin(yaw))*speed,
    (-forward*Math.cos(yaw)-side*Math.sin(yaw))*speed];
}
export const playing=g=>g.phase==='live'||g.phase==='planted';
export function walkPlayer(game,p,c,dt) {
  if (!p.hp || (!preparing(game) && !playing(game))) return;
  const [dx,dz]=stride(c,c.yaw??p.yaw,dt);
  const x=p.x,z=p.z;
  move(p,dx,dz,preparing(game)?game:null);
  p.speed=Math.hypot(p.x-x,p.z-z)/Math.max(.001,dt);
}
export function validSession(s) {
  return !!s && typeof s.id==='string' && s.id.length>0 && s.id.length<=256 &&
    (s.mapId===undefined || s.mapId==='dead-dust') && ['bomb','elimination'].includes(s.mode) && Array.isArray(s.players) &&
    s.players.length>=2 && s.players.length<=8 && new Set(s.players).size===s.players.length &&
    s.players.every(uid=>typeof uid==='string' && /^[a-zA-Z0-9_:-]{1,40}$/.test(uid));
}

// The first UID in the ticket roster owns the simulation. The other browsers
// send controls only. Never accept damage, ammo, positions or clocks from them.
export class Round {
  constructor(session,now) {
    if (!validSession(session)) throw new Error('Neplatné vstupenky');
    this.mode=session.mode;
    this.wins=session.wins===1 ? 1 : 2;
    this.players=[...session.players].sort().map((uid,i)=>({
      uid,i,team:null,arms:new Armory(),seq:0,last:now,controls:neutral(),...spawn(i),armed:false,
      hp:100,pitch:0,speed:0,progress:0,kills:0,shots:0,
    }));
    this.score=[0,0];
    this.phase='teams';
    this.round=1;
    this.until=0;
    this.bomb=this.winner=this.reason=null;
    this.effects=[];
  }
  input(i,data,now) {
    const p=this.players[i];
    if (!p || !data || !Number.isSafeInteger(data.seq) || data.seq<=p.seq || this.phase==='end') return false;
    const {forward,side,yaw,pitch,slot}=data;
    if (![forward,side,yaw,pitch].every(Number.isFinite) || Math.abs(forward)>1 || Math.abs(side)>1 ||
        Math.abs(yaw)>Math.PI+.001 || Math.abs(pitch)>1.401 || !validSlot(slot)) return false;
    p.seq=data.seq;
    p.last=now;
    if (data.round!==this.round || !p.hp || (!preparing(this) && !playing(this))) return true;
    p.yaw=yaw;
    p.pitch=pitch;
    // A packet sent before the start can never fire, even if it arrives late.
    const live=playing(this) && playing(data) && p.armed;
    const held=data.held===true;
    if (!live && held) p.triggerLocked=true;
    if (!held) p.triggerLocked=false;
    const shoot=live && !p.triggerLocked;
    const use=data.use===true;
    p.controls={forward,side,slot:p.armed?slot:2,aim:live && data.aim===true,
      held:shoot && held,pressed:shoot && (data.pressed===true || p.controls.pressed),
      use:live && use,reload:live && (data.reload===true || p.controls.reload)};
    // Pressing E in the lobby or holding it all the way to the counter
    // cannot collect a replica. Test the edge at the authoritative position.
    if (preparing(this) && !p.armed && use && !p.using && atRack(p)) {
      p.armed=true;
      p.arms.equip(2,false);
    }
    p.using=use;
    return true;
  }
  stage(now) {
    this.phase='staging';
    this.until=0;
    this.reason=this.winner=this.bomb=null;
    this.effects=[];
    const count=[0,0];
    for (const p of this.players) {
      const base=bases[p.team], s=p.team ? 1 : -1;
      const n=count[p.team]++;
      Object.assign(p,{x:base.x-1.6,z:s*(laneZ+(n-1.5)*1.1),yaw:-Math.PI/2,
        hp:100,pitch:0,speed:0,progress:0,shots:0,controls:neutral(),armed:false});
      p.arms.restore([]);
    }
  }
  finish(team,reason,now) {
    this.winner=team;
    this.reason=reason;
    if (team!==null) this.score[team]++;
    this.phase=this.score.includes(this.wins) ? 'end' : 'result';
    this.until=now+(this.phase==='end' ? 8000 : 5000);
    for(const p of this.players) {p.progress=0;p.speed=0;}
  }
  step(dt,now) {
    if (this.phase==='end') return;
    if (this.phase==='result') {
      if (now>=this.until) {this.round++;this.stage(now);}
      return;
    }
    if (playing(this) && now>=this.until) {
      if (this.bomb) return this.finish(1,'blast',now);
      if (this.mode==='bomb') return this.finish(0,'time',now);
      const points=[0,0];
      for(const p of this.players) points[p.team]+=p.hp;
      return this.finish(points[0]===points[1]?null:Number(points[1]>points[0]),points[0]===points[1]?'draw':'time',now);
    }
    for (const p of this.players) {
      if (!p.hp) continue;
      if (now-p.last>420) p.controls=neutral();
      const c=p.controls,a=p.arms;
      walkPlayer(this,p,c,dt);
      if (p.team===null && p.x>=gateX) p.team=Number(p.z>0);
      if (!p.armed) continue;
      if (c.slot && c.slot!==a.slot) a.equip(c.slot,c.held);
      if (c.reload) {a.startReload();c.reload=false;}
      const act=action(this,p);
      if (act && c.use && !a.reload && !c.held && !c.pressed && !c.forward && !c.side) {
        p.progress+=dt/act.duration;
        if (p.progress>=1) {
          if (this.bomb) return this.finish(0,'defused',now);
          this.bomb={x:round(p.x),z:round(p.z),name:act.site.name};
          this.phase='planted';
          this.until=now+30000;
          for(const q of this.players) q.progress=0;
        }
      } else p.progress=0;
      const live=playing(this);
      if (a.step(dt,{aim:c.aim,held:live&&c.held,pressed:live&&c.pressed})==='shot') this.fire(p);
      c.pressed=false;
    }
    if (!playing(this)) {
      if (this.players.some(p=>p.team===null)) return;
      if (!this.players.every(p=>p.armed && atBase(p) && now-p.last<1000)) {this.phase='staging';this.until=0;}
      else if(this.phase==='staging') {this.phase='count';this.until=now+3000;}
      else if(now>=this.until) {this.phase='live';this.until=now+100000;}
      return;
    }
    if (!this.players.some(p=>!p.team && p.hp)) this.finish(1,'eliminated',now);
    else if (!this.bomb && !this.players.some(p=>p.team && p.hp)) this.finish(0,'eliminated',now);
  }
  fire(p) {
    if (!playing(this) || !p.armed || !p.hp) return;
    const a=p.arms,gun=a.gun;
    const spread=(gun.pellets ? .04 : .009*(Math.max(0,a.bloom-.37)+p.speed*.04))*(1-a.zoom*.7);
    const count=gun.pellets||1;
    let end,hit=false;
    for (let i=0;i<count;i++) {
      const theta=Math.random()*Math.PI*2, r=Math.sqrt(Math.random())*spread;
      const path=ray(p,this.players,p.yaw+Math.cos(theta)*r,p.pitch+Math.sin(theta)*r,gun.range);
      const q=path.victim;
      if (!end || q) end=path.end;
      if (!q || q.team===p.team) continue;
      hit=true;
      const damage=count===1 ? (path.head?100:gun.damage) : gun.damage*(path.head?2:1);
      q.hp=Math.max(0,q.hp-damage);
      if (!q.hp) {p.kills++;q.progress=q.speed=0;}
    }
    p.shots++;
    if (this.effects.length<16) this.effects.push([p.i,a.slot,...end.map(round),hit?1:0]);
  }
  snapshot(seq) {
    const {phase,round:number,score,reason,winner,bomb,until}=this;
    const players=this.players.map(p=>{
      const a=p.arms;
      return {team:p.team,armed:p.armed,ack:p.seq,x:round(p.x),z:round(p.z),yaw:round(p.yaw),pitch:round(p.pitch),speed:round(p.speed),
        hp:p.hp,progress:round(p.progress),kills:p.kills,slot:a.slot||2,mag:a.ammo?.rounds??0,reserve:a.ammo?.reserve??0,
        reload:round(a.reloadPhase),draw:round(a.draw),kick:round(a.kick),zoom:round(a.zoom)};
    });
    return {seq,phase,round:number,score:score.slice(),reason,winner,bomb,until,players,effects:this.effects.splice(0)};
  }
}
export function validSnapshot(s,count,seq) {
  return !!s && Number.isSafeInteger(s.seq) && s.seq>seq && phases.includes(s.phase) &&
    Number.isSafeInteger(s.round) && s.round>0 && Number.isFinite(s.until) &&
    [0,1,null].includes(s.winner) && (s.reason===null || reasons.includes(s.reason)) &&
    Array.isArray(s.score) && s.score.length===2 && s.score.every(x=>Number.isInteger(x)&&x>=0&&x<=2) &&
    (s.bomb===null || (Number.isFinite(s.bomb?.x) && Number.isFinite(s.bomb.z) && sites.some(t=>t.name===s.bomb.name && dist(s.bomb,t)<3.36))) &&
    (s.phase!=='planted' || s.bomb!==null) &&
    (!preparing(s) || (s.bomb===null && s.winner===null && s.reason===null)) &&
    Array.isArray(s.players) && s.players.length===count && s.players.every(p=>p &&
      Number.isSafeInteger(p.ack) && p.ack>=0 && typeof p.armed==='boolean' &&
      (p.armed ? p.team!==null : (s.phase==='teams'||s.phase==='staging') && p.slot===2 &&
        !p.mag && !p.reserve && !p.reload && !p.zoom && !p.kick && !p.draw) &&
      ([0,1].includes(p.team)||(s.phase==='teams' && p.team===null)) && validSlot(p.slot) &&
      (s.phase!=='count' || atBase(p)) &&
      [p.x,p.z,p.yaw,p.pitch,p.progress,p.speed,p.kick,p.zoom,p.reload,p.draw,p.hp,p.kills,p.mag,p.reserve].every(Number.isFinite) &&
      p.x> -55 && p.x<37 && Math.abs(p.z)<47 && Math.abs(p.pitch)<=1.41 && Math.abs(p.yaw)<=3.144 &&
      [p.zoom,p.draw,p.reload,p.kick,p.progress].every(v=>v>=0&&v<=1) &&
      p.hp>=0 && p.hp<=100 && p.mag>=0 && p.mag<=ARMS[p.slot].mag && p.reserve>=0 && p.reserve<=ARMS[p.slot].stock) &&
    [0,1].every(i=>occupied(s,i)<=capacity(s)) &&
    Array.isArray(s.effects) && (!preparing(s) || !s.effects.length) && s.effects.length<=16 && s.effects.every(f=>Array.isArray(f) && f.length===6 &&
      Number.isInteger(f[0]) && f[0]>=0 && f[0]<count && validSlot(f[1]) && f.every(Number.isFinite) &&
      f.slice(2,5).every(n=>Math.abs(n)<1000));
}
