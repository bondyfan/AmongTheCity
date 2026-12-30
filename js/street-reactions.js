import { PassingGesture } from './pedestrian-gesture.js';
import { dodgeFeet, gesturePose } from './characters/street-gestures.js';
import { witnessAge } from './theft/witness.js';
import { hash32, rnd01 } from './crowdsites.js';

// Priority, duration and time to reach the pose (seconds).
const gestures = {
  wait:[1,2.1,.52], rest:[1,2.35,.58], talk:[2,1.58,.26], wave:[3,1.49,.28],
  look:[4,1.14,.2], scan:[4,1.86,.24], angry:[5,1.37,.19], point:[5,1.68,.22],
  startle:[6,.56,.085], cover:[7,1.28,.13], dodge:[8,.77,.1],
};
const random = (p,salt) => rnd01(hash32(p.pid ?? 1,salt));

export class StreetReactions {
  constructor() {
    this.edit=new PassingGesture();
    this.upper=new Set();
    this.events=[];
    this.states=new WeakMap();
    this.time=0;
  }

  state(actor) {
    let s=this.states.get(actor);
    if (!s) {
      s={idle:0,next:3+random(actor,83)*3,serial:0};
      this.states.set(actor,s);
    }
    return s;
  }

  cue(actor,kind,x,z,hand,delay=0,then=null) {
    const s=this.state(actor), old=s.current;
    const [priority,duration,attack]=gestures[kind];
    if (old && (old.priority>priority || (old.priority===priority && old.age<old.duration-.15))) return;
    if (s.last===kind && this.time<s.until) return;
    const pos=actor.pos ?? actor;
    if (kind==='point') hand=Math.sign((x-pos.x)*Math.cos(actor.heading)-(z-pos.z)*Math.sin(actor.heading));
    const side=hand || (random(actor,++s.serial)<.5 ? -1 : 1);
    s.current={kind,x,z,hand:side,age:-delay,priority,duration,attack,then};
    s.previous=old?.age>0 ? old : null;
    s.last=kind;
    s.until=this.time+delay+duration+.38;
    s.idle=0;
  }

  // Sound and damage events arrive both before and after the pedestrian
  // pass. Coalesce nearby reports so a burst never restarts every flinch.
  event(kind,x,z,r,y) {
    if (!Number.isFinite(x+z) || !(r>0)) return;
    for (const e of this.events) {
      if (e.kind===kind && (e.x-x)**2+(e.z-z)**2<4) return;
    }
    if (this.events.length<24) this.events.push({kind,x,z,r,y});
  }

  // Called only for a line Chatter actually let through, including replies.
  line(p,id,mood) {
    const player=this.player;
    const addressed=player && id?.startsWith('player_near_') &&
      (player.pos.x-p.x)**2+(player.pos.z-p.z)**2<4**2 && Math.abs(player.y-p.mesh.position.y)<1;
    const target=addressed ? player.pos : null;
    const friendly=addressed && mood==='friendly';
    const kind=friendly ? 'wave' : mood==='angry' || mood==='annoyed' ? 'angry' :
      mood==='scared' || mood==='shocked' ? 'startle' : 'talk';
    this.cue(p,kind,target?.x,target?.z);
    if (addressed) {
      this.cue(player,friendly ? 'wave' : kind==='talk' ? 'talk' : 'look',p.x,p.z,0,.36);
    }
  }

  hear(actor,pos,y,e) {
    const dx=e.x-pos.x, dz=e.z-pos.z, d2=dx*dx+dz*dz;
    if (d2>e.r*e.r || Math.abs(e.y-y)>5) return;
    const facing=-(dx*Math.sin(actor.heading)+dz*Math.cos(actor.heading))>.48*Math.sqrt(d2);
    const delay=random(actor,71)*.14;
    const point=facing && d2>9 && (!actor.pid || random(actor,81)<.38);
    if (e.kind==='crash') {
      this.cue(actor,d2<64 ? 'startle' : 'look',e.x,e.z,0,delay,point ? 'point' : 'scan');
    } else if (e.kind==='horn') {
      this.cue(actor,d2<25 ? 'startle' : 'look',e.x,e.z,0,delay,d2<25 ? 'angry' : null);
    } else {
      this.cue(actor,d2<=(e.kind==='blast' ? 22 : 14)**2 ? 'cover' : 'startle',e.x,e.z,0,delay,'scan');
    }
  }

  pose(actor,body,pos,y,still,dt,contact) {
    if (!body?.parts || body.state?.actOn || actor.sidestep || actor.outside ||
        actor.boardCar || witnessAge(actor)!=null) {
      this.states.delete(actor);
      return;
    }
    for (const e of this.events) this.hear(actor,pos,y,e);
    let s=this.states.get(actor);
    if (!s && !still && !actor.conversing && !actor.dodge) return;
    s ??= this.state(actor);
    if (!still || actor.calm>0 || actor.dodge || contact) s.idle=0;
    else if (!s.current && !actor.conversing) {
      s.idle+=dt;
      if (s.idle>=s.next) {
        this.cue(actor,s.serial%2 ? 'rest' : 'wait',pos.x,pos.z);
        s.next=5+random(actor,s.serial+58)*4;
      }
    }
    if (!s.current && actor.conversing && !(actor.calm>0)) {
      this.cue(actor,'talk');
    }
    const c=s.current;
    if (c) {
      c.age+=dt;
      if (c.priority===1 && !still) c.release=(c.release ?? 1)-dt/.25;
      if (c.age>=c.duration || c.release<=0) {
        s.current=s.previous=null;
        if (c.then) this.cue(actor,c.then,c.x,c.z);
      } else if (!contact) {
        if (s.previous) {
          s.previous.age+=dt;
          gesturePose(this.edit,actor,body,s.previous,Math.min(1,1-c.age/c.attack));
          if (c.age>=c.attack) s.previous=null;
        }
        const before=this.edit.count;
        gesturePose(this.edit,actor,body,c,c.release);
        if (body.state && this.edit.count>before && !actor.fright && !actor.dodge)
          this.upper.add(body.state);
      }
    }
    if (actor.dodge) dodgeFeet(this.edit,body,actor.heading,actor.dodge);
  }

  // Runs after the regular poses and shoulder contacts. Restore in reverse
  // order at the start of the next simulation tick, even on a change of mode.
  update(dt,walkers,focus,contact,allow) {
    this.time+=dt;
    this.upper.clear();
    const player=allow && contact?.player;
    if (this.player && this.player!==player) this.states.delete(this.player);
    this.player=player;
    for (const p of walkers) {
      if (p.state!=='walk' || p.dead || p.carried || (p.x-focus.x)**2+(p.z-focus.z)**2>25**2) {
        this.states.delete(p);
        continue;
      }
      this.pose(p,p.cit,p,p.mesh.position.y,p.pose===1,dt,contact?.near?.get(p)?.gesture.active);
    }
    if (player) {
      for (const b of contact.bumps) if (b.force>.6) {
        this.cue(player,'angry',b.ped.x,b.ped.z,0,.66);
        this.cue(b.ped,'angry',player.pos.x,player.pos.z,0,.66);
      }
      this.pose(player,player._cit,player.pos,player.y,player.speed<.05,dt,contact.gesture.active);
    }
    this.events.length=0;
  }
}
