import * as T from 'three';
import { INTERIOR } from '../config.js';
import { worldT } from '../worldclock.js';
import { approachLength, BAR, CLUBS, STAIR, contains, layout, push, rise, threshold } from './plan.js';
import { envelope } from './acoustics.js';
import { ClubSound } from './audio.js';
import { interior } from './decor.js';
import { exterior } from './street.js';
import { crowd } from './crowd.js';
import { Duplex } from './duplex/world.js';

function roomGroup(parent,p,base) {
  const root=new T.Group();
  root.name=p.label;
  root.position.set(p.x,base,p.z);
  root.rotation.y=p.angle;
  parent.add(root);
  return root;
}

function site(p) {
  const plan=layout(p);
  return {
    p,plan,base:null,apron:approachLength(p),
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
  constructor(scene,world) {
    this.scene=scene;
    this.world=world;
    this.sites=CLUBS.map(site);
    this.sound=new ClubSound();
    this.clock={value:new T.Vector2()};
    this.duplex=new Duplex(scene,world,this.clock);
    const span={u0:-1.33,u1:1.33,v0:.1,v1:7.65};
    // Same rotated cutout as the station staircases. It clips every ground
    // batch, including orthophotos, through the existing fragment shader.
    // Footings can extend metres below the pavement. Trim those only below
    // the cellar ceiling, leaving the floors and shops above it intact.
    const cellar={u0:-BAR.width,u1:BAR.width,v0:STAIR.end-.12,v1:BAR.end};
    this.cut={name:'proste',x:BAR.x,z:BAR.z,c:BAR.c,s:-BAR.s,under:{...cellar,v0:0},
      flights:[{span},{span:cellar,below:1.13}],materials:new WeakMap(),ceiling:{value:0}};
  }

  update(x,z) {
    this.near=this.duplex.update(x,z)?this.duplex:null;
    for(const s of this.sites) {
      const {p,plan}=s;
      const d=Math.hypot(x-p.x,z-p.z);
      if(d<1450 && (!s.front || (d<65 && !s.room)) && this.world.terrain.ready(p.x,p.z)) {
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
      if(d<65) {
        this.near=s;
        if(!s.room) {
          s.room=roomGroup(this.scene,p,s.base);
          s.lights=interior(s.room,p,plan,this.clock);
        }
      }
      if(s.room) {
        const q=p.local(x,z);
        s.room.visible=d<65 && (q.v>=0 || Math.abs(q.u)<7);
      }
      if(s.guests && d>43) {
        s.guests.dispose();
        s.guests=null;
      }
    }
  }

  inside(x,z,y) { return this.near?.inside(x,z,y) ?? false; }
  use(player) { return this.near===this.duplex && this.duplex.use(player); }
  hint({pos,y}) {
    const s=this.near;
    if(s===this.duplex)return s.hint({pos,y});
    if(!s?.inside(pos.x,pos.z,y)) return null;
    const rx=this.sound.rx;
    const text=rx.status==='blocked'?'Kliknutím zapneš zvuk':
      rx.status==='retry'?'Obnovuji spojení':rx.status==='loading'?'Ladím…':
      rx.status==='live'||this.sound.shared?'Evropa 2':'';
    return text?s.p.label+'  ·  '+text:s.p.label;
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
    const t=worldT(),beat=t*Math.PI*(p===BAR?116:128)/30;
    const energy=.19+.12*Math.sin(beat)+.58*pulse;
    this.clock.value.set(t%(Math.PI*200),energy);
    s.lights(t,energy);
    const inside=s.inside(x,z,player.y);
    const close=(q.v<0 && Math.abs(q.u)<4 && q.v>-(p===BAR?3:17)) || inside;
    if(!close && !s.guests) return;
    if(!close && Math.hypot(q.u,q.v)>32) {
      s.guests.dispose();
      s.guests=null;
      return;
    }
    if(!close && (q.v>0 || Math.abs(q.u)>7)) {
      s.guests?.shadows?.reset();
      if(s.guests) for(const a of s.guests.people) a.c.group.visible=false;
      return;
    }
    s.guests??=crowd(room,p,plan);
    s.guests.step(t,beat,energy,q);
  }
}
