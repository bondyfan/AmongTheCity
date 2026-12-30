import { doorKit } from './front-door-kit.js';
import { WALK } from './config.js';
import { sfxAt } from './audio.js';
import { boxHit } from './interior-ray.js';

// The ordinary front door belongs to the standing facade, including while
// furniture is streaming. The moving parts share the wall's instance buffer.
export function fitFront(model,pieces) {
  if (!model.plan.ordinaryDoor) return;
  const host=pieces.find(p=>p.frontAnchor);
  if (!host) return;
  const kit=doorKit(model.plan);
  (host.dress??=[]).push(...kit.parts);
  model.entryLeaves=kit.leaves;
  model.frontDoor=new FrontDoor(model,host,kit);
}

class FrontDoor {
  constructor(model,host,kit) {
    this.model=model;
    this.host=host;
    this.kit=kit;
    this.solids=kit.leaves;
    this.handle={};
    for (const leaf of this.solids) leaf.target={d:this.handle};
    this.e=model.plan.entrance;
    this.open=false;
    this.travel=0;
    this.direction=1;
  }
  local(pos) {
    const {x,z,nx,nz}=this.e, dx=pos.x-x, dz=pos.z-z;
    return {u:dx*nz-dz*nx, out:dx*nx+dz*nz-this.kit.depth};
  }
  near(player) {
    const {model:m,kit,e}=this;
    if (!player || this.host.dead || m.frontDoor!==this ||
        Math.abs(player.y-kit.floor)>1.15) return false;
    const {u,out}=this.local(player.pos);
    if (Math.abs(u)>e.w/2+.1 || Math.hypot(u,out)>2.05) return false;
    // Do not grab the handle through the neighbouring wall or a partition.
    const o={...player.pos,y:player.y+1.23};
    const d={x:e.x+kit.depth*e.nx-o.x,z:e.z+kit.depth*e.nz-o.z,y:kit.floor+1.09-o.y};
    let blocked=false;
    m.tracePieces(o,d,1,b=>{
      if (!blocked && !b.dead && !kit.leaves.includes(b) && b.top>=kit.floor+.94 &&
          boxHit(b,o,d,.98,m)) blocked=true;
    });
    return !blocked;
  }
  obstructed(player,occupants) {
    const close=(pos,y,r)=>{
      if (!pos || Math.abs(y-this.kit.floor)>1.15) return false;
      const {u,out}=this.local(pos), half=this.e.w/2;
      if (Math.abs(u)>half+r || out*this.direction>r+.07) return false;
      return Math.hypot(Math.max(0,half-Math.abs(u)),out)<half+r+.07;
    };
    return close(player?.pos,player?.y,WALK.radius) ||
      occupants?.some(o=>o.model===this.model && close(o,o.y,.3));
  }
  hint(mobile) {
    if (this.warning>0) return 'Ustupte ode dveří';
    if (this.pending) return 'Připravuji vstup…';
    const action=this.open?'zavřít':'otevřít';
    return this.model.plan.label+' · '+(mobile ? action+' dveře' : 'F '+action);
  }
  use(player,occupants) {
    if (!this.near(player)) return false;
    if (!this.model.interiorBuilt || this.model.roomsHidden) {
      this.pending=true;
      return true;
    }
    this.pending=false;
    if (!this.travel) this.direction=this.local(player.pos).out<0 ? -1 : 1;
    if (this.open && this.obstructed(player,occupants)) {
      this.warning=1;
      return true;
    }
    this.warning=0;
    this.open=!this.open;
    if (this.open) this.sound(true);
    return true;
  }
  sound(open) {
    sfxAt(open?'door_open':'door_close',.65,this.e.x,this.e.z,14);
  }
  step(dt,player,occupants) {
    const m=this.model;
    if (m.frontDoor!==this || this.host.dead) return false;
    if (this.pending) {
      if (!this.near(player)) this.pending=false;
      else if (m.interiorBuilt && !m.roomsHidden) this.use(player,occupants);
      else return true;
    }
    if (this.warning>0) this.warning-=dt;
    // A closer returns the leaves to the street pose once the visitor
    // has moved away. Reverse it if somebody steps into their sweep.
    const far=!player || Math.hypot(player.pos.x-this.e.x,player.pos.z-this.e.z)>3.8;
    this.away=far ? (this.away??0)+dt : 0;
    if (this.away>.65) this.open=false;
    if (!this.open && this.travel && this.obstructed(player,occupants)) this.open=true;
    const next=Math.max(0,Math.min(1,this.travel+(this.open?1:-1)*dt*2.35));
    if (next!==this.travel) {
      this.travel=next;
      this.kit.pose(this.direction*next*next*(3-2*next)*Math.PI/2);
      m.moveFront();
      if (!next) this.sound(false);
    }
    return this.open || this.travel>0;
  }
}
