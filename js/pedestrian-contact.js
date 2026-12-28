import { INTERIOR, WALK } from './config.js';
import { actors } from './npc-impact.js';
import { WALK_RADIUS } from './pedestrian-impact.js';
import { PassingGesture } from './pedestrian-gesture.js';

// Two shoulders can turn a little closer than two solid wall probes.
const GAP = WALK.radius + WALK_RADIUS - .16;
const RELEASE = GAP + .42;
const STEP = .14;
const clamp = x => Math.max(0, Math.min(1, x));

function wallProbe(world, pos, radius, y) {
  return world.collide(pos, radius, {
    interior:true, waterEntry:true, aboveY:y+.3,
    yLo:y+INTERIOR.stepUp-.06, yHi:y+INTERIOR.headroom,
  });
}

// A scheduled walker steps off the route locally, without changing its
// clock, destination, crossing order or speed. A stationary player gets
// a full berth. At a run there's only time to give a little ground.
export function giveWay(p, contact, dx, dz, dt, moving) {
  const player = contact?.player;
  let a = p.passStep, amount = 0;
  const y = p.mesh.position.y;
  if (player && moving && !(p.calm > 0) && !p.sidestep && Math.abs(y-player.y) < .75) {
    const x = player.pos.x-p.x, z = player.pos.z-p.z;
    const ahead = x*dx+z*dz, side = z*dx-x*dz;
    if (ahead > -1.3 && ahead < 2.1 && Math.abs(side) < GAP+.12) {
      if (!a) {
        if (ahead < 0) return;
        const sign = Math.abs(side) > .04 ? -Math.sign(side) : 1;
        a = p.passStep = {x:0, z:0, sign};
      }
      const room = GAP+.12 + a.sign*side;
      amount = a.sign * Math.min(.76, room, .77/(1+player.speed)) *
        clamp((2.1-ahead)/1.35) * clamp((ahead+1.3)/.72);
    }
  }
  if (!a) return;
  const u = -dz*amount-a.x, v = dx*amount-a.z;
  const k = Math.min(1-Math.exp(-dt*10), dt*1.35/(Math.hypot(u,v)||1));
  const next = {x:p.x+a.x+u*k, z:p.z+a.z+v*k};
  if (wallProbe(contact.world,next,WALK_RADIUS,y) ||
      Math.abs(contact.world.supportY(next.x,next.z,y+INTERIOR.stepUp)-y) > INTERIOR.stepUp) {
    // A wall or a drop takes precedence over giving the player extra room.
    a.x *= Math.exp(-dt*10);
    a.z *= Math.exp(-dt*10);
  } else {
    a.x = next.x-p.x;
    a.z = next.z-p.z;
  }
  if (!amount && a.x*a.x+a.z*a.z < .000025) p.passStep = null;
  else { p.x += a.x; p.z += a.z; }
}

function sideOf(heading, x, z, fallback) {
  const d = x*Math.cos(heading)-z*Math.sin(heading);
  return Math.abs(d) > .025 ? Math.sign(d) : fallback;
}

export class PedestrianContact {
  constructor() {
    this.near = new Map();
    this.gesture = new PassingGesture();
    this.bumps = [];
  }

  resetFrame() {
    this.gesture.restore();
    for (const a of this.near.values()) a.gesture.restore();
    this.player = null;
    this.bumps.length = 0;
  }

  begin(player, world) {
    this.player = player;
    this.world = world;
    this.x = player.pos.x;
    this.z = player.pos.z;
    this.y = player.y;
  }

  collect(list, range) {
    if (!list) return;
    for (const p of list) {
      if ((Math.abs(p.x-this.x) > range || Math.abs(p.z-this.z) > range) && !this.near.get(p)?.gesture.active) continue;
      if (p.state !== 'walk' || p.dead || p.carried || p.pose === 2 || p.hang ||
          !p.mesh?.parent || !p.mesh.visible || p.mesh === this.player.mesh ||
          p.cit?.state?.kind === 'sit' || Math.abs(p.mesh.position.y-this.y) > .75) continue;
      let a = this.near.get(p);
      if (!a) {
        a = {x:p.x, z:p.z, gesture:new PassingGesture()};
        this.near.set(p,a);
      }
      a.live = true;
      a.dx = p.x-a.x;
      a.dz = p.z-a.z;
      // Rebase a freshly streamed or network-corrected actor.
      if (a.dx*a.dx+a.dz*a.dz > 1) {
        a.x = p.x; a.z = p.z; a.dx = a.dz = 0;
      }
      this.travel = Math.max(this.travel, Math.abs(a.dx)+Math.abs(a.dz));
    }
  }

  resolve(dt, walkers, allowGesture) {
    const player = this.player;
    if (!player || !player.grounded || !(dt > 0)) {
      this.near.clear();
      this.gesture.age = Infinity;
      return;
    }
    const {pos} = player, world = this.world;
    const dx = pos.x-this.x, dz = pos.z-this.z, dist = Math.hypot(dx,dz);
    // A transfer across town has no walkable segment to test.
    if (dist > 3) {
      this.near.clear();
      this.gesture.age = Infinity;
      return;
    }
    this.travel = 0;
    for (const a of this.near.values()) a.live = false;
    const range = 2.4+dist;
    this.collect(walkers, range);
    this.collect(world.interiors?.occupants, range);
    this.collect(actors(world.scene), range);
    for (const [p,a] of this.near) if (!a.live) this.near.delete(p);

    if (this.near.size) {
      // Subdivide relative travel, including an oncoming person's step.
      // Only replay the already wall-checked path when somebody deflects it.
      const n = Math.ceil((dist+this.travel)/STEP) || 1;
      const point = {x:this.x, z:this.z};
      let changed = false;
      for (let i=1; i<=n; i++) {
        const fromX = point.x, fromZ = point.z;
        point.x += dx/n;
        point.z += dz/n;
        for (const [p,a] of this.near) {
          if (this.slide(point,p,a,i,n,dx,dz,dist,dt)) changed = true;
        }
        if (!changed) continue;
        // A second pass covers a neighbour or wall beside the first person.
        wallProbe(world,point,WALK.radius,this.y);
        for (const a of this.near.values()) {
          const cx = a.x+a.dx*i/n, cz = a.z+a.dz*i/n;
          const x = point.x-cx, z = point.z-cz;
          if (x*x+z*z >= GAP*GAP-1e-8) continue;
          // In a narrow gap another sideways push can undo the first one.
          // Shorten the step to the near tangent plane instead.
          const bx = fromX-cx, bz = fromZ-cz, before = Math.hypot(bx,bz);
          if (before >= GAP-1e-8) {
            const vx = point.x-fromX, vz = point.z-fromZ;
            const t = before <= GAP ? 0 : before*(before-GAP)/-(bx*vx+bz*vz);
            point.x = fromX+vx*t;
            point.z = fromZ+vz*t;
          } else {
            // A moving walker has already reached the old position.
            const d = Math.hypot(x,z);
            if (!d) continue;
            point.x = cx+x*GAP/d;
            point.z = cz+z*GAP/d;
          }
          wallProbe(world,point,WALK.radius,this.y);
        }
      }
      if (changed) {
        const floor = world.supportY(point.x,point.z,this.y+INTERIOR.stepUp);
        if (Math.abs(floor-this.y) <= INTERIOR.stepUp) {
          pos.x = point.x; pos.z = point.z; player.y = floor;
        } else {
          pos.x = this.x; pos.z = this.z; player.y = this.y;
        }
        player.mesh.position.set(pos.x,player.y,pos.z);
      }
      for (const [p,a] of this.near) {
        a.x = p.x; a.z = p.z;
        if ((pos.x-p.x)**2+(pos.z-p.z)**2 > RELEASE**2) a.touched = a.turned = false;
        a.gesture.apply(p.cit,dt,true);
      }
    }
    if (allowGesture) this.gesture.apply(player._cit,dt,false);
    else this.gesture.age = Infinity;
  }

  slide(point,p,a,i,n,dx,dz,dist,dt) {
    const cx = a.x+a.dx*i/n, cz = a.z+a.dz*i/n;
    const x = point.x-cx, z = point.z-cz;
    const d2 = x*x+z*z;
    if (d2 >= .94**2) return false;
    const d = Math.sqrt(d2);
    const rx = dx-a.dx, rz = dz-a.dz;
    const travel = Math.hypot(rx,rz);
    const nx = d > .00001 ? x/d : travel ? -rx/travel : 1;
    const nz = d > .00001 ? z/d : travel ? -rz/travel : 0;
    const closing = -(rx*nx+rz*nz);
    const tangent = rx*nz-rz*nx;
    if (d > GAP) {
      // Feather past an off-centre shoulder. Leave room for a direct
      // approach to make contact, and never steer when walking away.
      if (closing <= 0 || !dist || Math.abs(tangent) < travel*.35) return false;
      const clearance = Math.abs(tangent)*d/travel;
      if (!a.turned && !a.touched && clearance < GAP+.17 && d < .84) {
        a.turned = true;
        this.gesture.start(sideOf(this.player.heading,-nx,-nz,-Math.sign(tangent)),0);
      }
      if (clearance > GAP) return false;
      const shift = Math.min(closing,dist)/n * .38 * (.94-d)/(.94-GAP);
      point.x += nx*shift; point.z += nz*shift;
      return true;
    }
    const side = Math.abs(tangent) > travel*.035 ? Math.sign(tangent) : a.side || ((p.pid&1) ? 1 : -1);
    a.side = side;
    if (!a.touched && closing > .28*dt) {
      a.touched = true;
      const force = clamp(closing/dt/WALK.jog);
      if (!(p.calm > 0 || p.flee > 0 || p.fright || p.sidestep)) {
        a.gesture.start(sideOf(p.heading ?? p.mesh.rotation.y,nx,nz,side),force);
        this.bumps.push({ped:p, force});
        this.gesture.start(sideOf(this.player.heading,-nx,-nz,-side),force);
      }
    }
    // Shed the inward component. On centreline use a small part of it
    // to start sliding, so holding forward never pins two people together.
    const slide = side * Math.max(0, closing*.52-Math.abs(tangent))/n;
    point.x = cx + nx*GAP + nz*slide;
    point.z = cz + nz*GAP - nx*slide;
    return true;
  }
}
