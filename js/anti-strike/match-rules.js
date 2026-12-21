import { ARMS, Armory } from '../armory.js';
import { bases, sites, ray, move } from './match-map.js';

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
export const atBase=p=>p.team!==null && dist(p,bases[p.team])<=3.35;
export function validSession(s) {
  return !!s && typeof s.id==='string' && s.id.length>0 && s.id.length<=256 &&
    ['bomb','elimination'].includes(s.mode) && Array.isArray(s.players) &&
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
      uid,i,team:null,arms:new Armory(),seq:0,last:now,controls:neutral(),x:7,z:32,yaw:Math.PI,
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
    const {forward,side,yaw,pitch,slot,team}=data;
    if (![forward,side,yaw,pitch].every(Number.isFinite) || Math.abs(forward)>1 || Math.abs(side)>1 ||
        Math.abs(yaw)>Math.PI+.001 || Math.abs(pitch)>1.401 || !validSlot(slot)) return false;
    p.seq=data.seq;
    p.last=now;
    if (this.phase==='teams') {
      if ((team===0||team===1) && p.team!==team &&
          this.players.filter(q=>q.team===team).length<Math.ceil(this.players.length/2)) p.team=team;
      if (this.players.every(q=>q.team!==null)) this.stage(now);
      return true;
    }
    if (data.round!==this.round || data.phase==='teams' || !p.hp) return true;
    p.yaw=yaw;
    p.pitch=pitch;
    p.controls={forward,side,slot,aim:data.aim===true,held:data.held===true,use:data.use===true,
      pressed:data.pressed===true||p.controls.pressed,reload:data.reload===true||p.controls.reload};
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
      Object.assign(p,{x:base.x+([0,1,-1,0][n]),z:s*(38.5+(n===3?1:0)),yaw:p.team?0:Math.PI,
        hp:100,pitch:0,speed:0,progress:0,shots:0,controls:neutral(),last:now});
      p.arms.restore([]);
      p.arms.equip(2,false);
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
    if (this.phase==='teams' || this.phase==='end') return;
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
      if (c.slot && c.slot!==a.slot) a.equip(c.slot,c.held);
      if (c.reload) {a.startReload();c.reload=false;}
      const [dx,dz]=stride(c,p.yaw,dt);
      const x=p.x,z=p.z;
      move(p,dx,dz);
      if (!playing(this) && Math.sign(bases[p.team].z)*p.z<24) p.z=z;
      p.speed=Math.hypot(p.x-x,p.z-z)/Math.max(.001,dt);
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
      if (!this.players.every(atBase)) {this.phase='staging';this.until=0;}
      else if(this.phase==='staging') {this.phase='count';this.until=now+3000;}
      else if(now>=this.until) {this.phase='live';this.until=now+100000;}
      return;
    }
    if (!this.players.some(p=>!p.team && p.hp)) this.finish(1,'eliminated',now);
    else if (!this.bomb && !this.players.some(p=>p.team && p.hp)) this.finish(0,'eliminated',now);
  }
  fire(p) {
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
      return {team:p.team,x:round(p.x),z:round(p.z),yaw:round(p.yaw),pitch:round(p.pitch),speed:round(p.speed),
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
    Array.isArray(s.players) && s.players.length===count && s.players.every(p=>p &&
      ([0,1].includes(p.team)||(s.phase==='teams' && p.team===null)) && validSlot(p.slot) &&
      [p.x,p.z,p.yaw,p.pitch,p.progress,p.speed,p.kick,p.zoom,p.reload,p.draw,p.hp,p.kills,p.mag,p.reserve].every(Number.isFinite) &&
      Math.abs(p.x)<37 && Math.abs(p.z)<41 && Math.abs(p.pitch)<=1.41 && Math.abs(p.yaw)<=3.144 &&
      [p.zoom,p.draw,p.reload,p.kick,p.progress].every(v=>v>=0&&v<=1) &&
      p.hp>=0 && p.hp<=100 && p.mag>=0 && p.mag<=ARMS[p.slot].mag && p.reserve>=0 && p.reserve<=ARMS[p.slot].stock) &&
    Array.isArray(s.effects) && s.effects.length<=16 && s.effects.every(f=>Array.isArray(f) && f.length===6 &&
      Number.isInteger(f[0]) && f[0]>=0 && f[0]<count && validSlot(f[1]) && f.every(Number.isFinite) &&
      f.slice(2,5).every(n=>Math.abs(n)<1000));
}
