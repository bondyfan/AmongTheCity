import * as T from 'three';
import { INTERIOR } from '../config.js';
import { worldT } from '../worldclock.js';
import { approachLength, BAR, CLUBS, STAIR, contains, layout, push, rise, threshold } from './plan.js';
import { envelope } from './acoustics.js';
import { ClubSound } from './audio.js';
import { interior } from './decor.js';
import { exterior } from './street.js';
import { crowd, dance } from './crowd.js';
import { queuePlan } from './guests.js';
import { eat } from '../vitals.js';
import { Duplex } from './duplex/world.js';
import { DOOR } from './duplex/plan.js';

// Describe the full paved strip, including the open stairwell, to GrassAccess.
// Keep one stable plan per entrance so the grass grid can reuse its cache.
function walkway(p,u,inside,apron) {
  const end=inside+apron;
  const entrance={...p.at(u,inside),nx:-p.s,nz:-p.c,w:2.8};
  return {plan:{entrance,approach:[{start:end+.35,end}]}};
}

function roomGroup(parent,p,base) {
  const root=new T.Group();
  root.name=p.label;
  root.position.set(p.x,base,p.z);
  root.rotation.y=p.angle;
  parent.add(root);
  return root;
}

function action(s,q) {
  const {bars,floor}=s.plan;
  for(const b of bars) {
    const side=(b.u-q.u)*b.sign;
    if(side>0 && side<Math.min(1.84,Math.abs(b.u)-.24) && Math.abs(q.v-b.v)<b.d/2+.24)
      return 'drink';
  }
  if(Math.abs(q.u)<floor.half && q.v>floor.from-.55 && q.v<s.p.stage)return 'dance';
}

function site(p) {
  const plan=layout(p);
  return {
    p,plan,base:null,apron:approachLength(p),
    range:Math.max(65,Math.hypot(p.width,p.end)+12),
    inside(x,z,y) {
      if(this.base===null) return false;
      const {u,v}=p.local(x,z);
      if(!contains(p,u,v)) return false;
      const foot=this.base+rise(p,v);
      return y>=foot-.72 && y<foot+(p===BAR?2.16:plan.H-.2);
    },
  };
}

export class MusicClubs {
  constructor(scene,world,clubs=CLUBS) {
    this.scene=scene;
    this.world=world;
    this.sites=clubs.map(site);
    this.sound=new ClubSound();
    this.clock={value:new T.Vector2()};
    this.duplex=new Duplex(scene,world,this.clock);
    this.walkways=this.sites.map(({p,apron})=>walkway(p,0,p===BAR?STAIR.end+.25:1,apron));
    this.walkways.push(walkway(this.duplex.p,DOOR,1,2.4));
    const span={u0:-1.33,u1:1.33,v0:.1,v1:7.65};
    // Same rotated cutout as the station staircases. It clips every ground
    // batch, including orthophotos, through the existing fragment shader.
    // Footings can extend metres below the pavement. Trim those only below
    // the cellar ceiling, leaving the floors and shops above it intact.
    const cellar={u0:-BAR.width,u1:BAR.width,v0:STAIR.end-.12,v1:BAR.end};
    this.cut={name:'proste',x:BAR.x,z:BAR.z,c:BAR.c,s:-BAR.s,under:{...cellar,v0:0},
      flights:[{span},{span:cellar,below:1.13}],materials:new WeakMap(),ceiling:{value:0}};
  }

  update(x,z,y) {
    const previous=this.near;
    this.near=this.duplex.update(x,z)?this.duplex:null;
    let closest=this.near?this.duplex.distance(x,z,y):Infinity;
    for(const s of this.sites) {
      const {p,plan}=s;
      const d=Math.hypot(x-p.x,z-p.z);
      if(d<1450 && (!s.front || (d<s.range && !s.room)) && this.world.terrain.ready(p.x,p.z)) {
        s.base=this.world.heightAt(p.x,p.z)+threshold(p)-p.drop;
        if(p===BAR) this.cut.ceiling.value=s.base+p.drop+.65;
        if(s.front) s.front.position.y=s.base;
        else {
          s.front=roomGroup(this.scene,p,s.base);
          const toe=p.at(0,-s.apron);
          s.lift=s.base+p.drop-this.world.heightAt(toe.x,toe.z);
          exterior(s.front,p,this.clock,s.lift);
        }
      }
      if(!s.front) continue;
      s.front.visible=d<1450;
      const local=d<s.range?p.local(x,z):null;
      // A neighbouring entrance can be closer than this hall’s own door.
      const distance=local && contains(p,local.u,local.v)?0:d;
      if(local && distance<closest) {
        this.near=s;closest=distance;
        if(!s.room) {
          s.room=roomGroup(this.scene,p,s.base);
          s.lights=interior(s.room,p,plan,this.clock);
          s.line=queuePlan(p,plan,s.lift,s.apron);
        }
      }
      if(s.room) {
        s.room.visible=!!local && (local.v>=0 || Math.abs(local.u)<9);
      }
      if(s.queue && d>27) {
        s.queue.dispose();
        s.queue=null;
      }
      if(s.guests && distance>43) {
        s.guests.dispose();
        s.guests=null;
      }
    }
    if(previous===this.duplex && this.near && previous!==this.near)previous.deactivate();
    else if(previous && previous!==this.near) {
      previous.dancing=false;
      previous.guests?.hide();
      previous.queue?.hide();
      if(previous.lights)previous.lights.hide();
    }
  }

  get dancing() {return !!this.near?.dancing;}
  get ride() {return this.duplex.ride;}
  danceView(player,yaw) {
    const s=this.near;
    if(s===this.duplex)return s.danceView(player,yaw);
    const q=s.p.local(player.pos.x,player.pos.z),a=yaw-s.p.angle;
    for(let d=.65;d<2.86;d+=.14) {
      const probe={u:q.u+d*Math.sin(a),v:q.v+d*Math.cos(a)};
      if(push(s.plan.blocks,probe,.18,.9,2))return d-.14;
    }
    return 2.85;
  }

  inside(x,z,y) { return this.near?.inside(x,z,y) ?? false; }
  use(player) {
    const s=this.near,{pos,y}=player;
    if(s===this.duplex)return s.use(player);
    if(!s?.inside(pos.x,pos.z,y))return false;
    const target=action(s,s.p.local(pos.x,pos.z));
    if(target==='drink' && !(s.served>0)) {eat(8);s.served=3;}
    if(target==='dance' && player.grounded)s.dancing=!s.dancing;
    return !!target;
  }
  hint({pos,y}) {
    const s=this.near;
    if(s===this.duplex)return s.hint({pos,y});
    if(!s?.inside(pos.x,pos.z,y)) return null;
    const rx=this.sound.rx;
    const text=rx.status==='blocked'?'Kliknutím zapneš zvuk':
      rx.status==='retry'?'Obnovuji spojení':rx.status==='loading'?'Ladím…':
      rx.status==='live'||this.sound.shared?'Evropa 2':'';
    const target=action(s,s.p.local(pos.x,pos.z));
    const prompt=target==='dance'?(s.dancing?'E  přestat tančit':'E  tančit'):
      target==='drink'?(s.served>0?'Džus':'E  dát si džus'):'';
    return [s.p.label,prompt,text].filter(Boolean).join('  ·  ');
  }
  floor(x,z,maxY) {
    const s=this.near;
    if(!s) return;
    if(s===this.duplex)return s.floor(x,z,maxY);
    const {p,base}=s, {u,v}=p.local(x,z), top=base+p.drop;
    const feet=maxY-INTERIOR.stepUp;
    if(v<0 && v>=-s.apron && Math.abs(u)<1.39 && Math.abs(feet-top)<1.55)
      return top+s.lift*v/s.apron;
    if(s.inside(x,z,feet)) return base+rise(p,v);
  }
  stairs(x,z,y) {
    if(this.near===this.duplex)return this.duplex.stairs(x,z,y);
    if(this.near?.p!==BAR || !this.inside(x,z,y)) return false;
    return BAR.local(x,z).v<STAIR.end+.4;
  }
  look({pos,y},yaw,pitch) {
    if(this.near===this.duplex||!this.stairs(pos.x,pos.z,y)) return pitch;
    const {v}=BAR.local(pos.x,pos.z);
    // Let the view follow the slope when walking straight in either direction.
    // Yield to a deliberate look up/down and leave the saved pitch untouched.
    const facing=-Math.cos(yaw-BAR.angle);
    const k=T.MathUtils.smoothstep(v,0,1.3)*(1-T.MathUtils.smoothstep(v,5.1,7.44));
    const manual=T.MathUtils.smoothstep(Math.abs(pitch-.26),.05,.48);
    return pitch+k*(facing*.54-.075)*(1-manual);
  }
  // The street camera returns as soon as the feet cross the threshold.
  // Its full boom would still be behind the sign and the upstairs facade.
  clipEntrance(x,y,z,eye) {
    if(this.near?.p!==BAR || Math.abs(y-this.near.base-BAR.drop-1.5)>1.8) return false;
    const p=BAR.local(x,z);
    if(p.v>0 || p.v< -10) return false;
    const q=BAR.local(eye.x,eye.z);
    if(q.v<=-1.45 || q.v<=p.v) return false;
    const t=Math.max(.025,(-1.45-p.v)/(q.v-p.v));
    if(Math.abs(p.u+(q.u-p.u)*t)>2.1) return false;
    eye.x=x+(eye.x-x)*t;
    eye.y=y+(eye.y-y)*t;
    eye.z=z+(eye.z-z)*t;
    return Math.hypot(eye.x-x,eye.z-z)<.88;
  }
  // null means the ordinary street solver still owns this point. In the
  // cellar do not consult objects, props or neighbouring buildings above.
  collide(pos,r,opts) {
    const s=this.near;
    if(!s || !Number.isFinite(opts.aboveY)) return null;
    if(s===this.duplex)return s.collide(pos,r,opts);
    const {p,base,plan}=s;
    const q=p.local(pos.x,pos.z);
    const y=opts.aboveY-.3;
    const entrance=q.v>=-r-.14 && q.v<=.45 && Math.abs(q.u)<1.56;
    if(!entrance && !s.inside(pos.x,pos.z,y)) return null;
    if(entrance && (y<base+p.drop-.74 || y>base+p.drop+2.2)) return null;
    const hit=push(plan.blocks,q,r,opts.yLo-base,opts.yHi-base);
    if(hit) Object.assign(pos,p.at(q.u,q.v));
    return hit;
  }
  roomSound(x,y,z) {
    const s=this.near;
    if(!s?.inside(x,z,y)) return null;
    if(s.terrace?.(x,z,y))return null;
    const {u,v}=s.p.local(x,z);
    return {...envelope(s.p,u,v),club:true,inside:(a,b,c)=>s.inside(a,c,b??s.base)};
  }
  animate(dt,player,dir,enabled,car) {
    const s=this.near;
    if(!s && !this.sound.place) return;
    const pulse=this.sound.update(s,player,dir,enabled,car,dt);
    if(!s) return;
    if(s===this.duplex)return s.animate(worldT(),dt,player,pulse);
    const {p,room,plan}=s;
    const {x,z}=player.pos;
    const q=p.local(x,z);
    const t=worldT(),beat=t*Math.PI*p.bpm/30;
    const energy=.19+.12*Math.sin(beat)+.58*pulse;
    this.clock.value.set(t%(Math.PI*200),energy);
    const inside=s.inside(x,z,player.y);
    s.served=Math.max(0,(s.served||0)-dt);
    if(!inside||player.speed>.2||!player.grounded||player.ragdoll||action(s,q)!=='dance')s.dancing=false;
    if(s.dancing&&player._cit?.parts?.kneeL) dance(player._cit.parts,0,beat,0,energy);

    const frontage=q.v<2.6 && q.v> -21 && Math.abs(q.u)<9 && Math.abs(player.y-s.base-p.drop)<3.2;
    if(frontage) {
      s.queue??=crowd(room,p,s.line);
      s.queue.step(t,beat,energy,q);
    } else s.queue?.hide();
    const active=inside||(!p.drop && frontage && Math.abs(q.u)<4);
    if(active) {
      s.guests??=crowd(room,p,plan);
      s.guests.step(t,beat,energy,q);
    } else if(s.guests) {
      if(Math.hypot(q.u,q.v)>32) {s.guests.dispose();s.guests=null;}
      else s.guests.hide();
    }
    s.lights(t,energy,inside?q:null,active?s.guests:null,frontage?s.queue:null);
  }
}
