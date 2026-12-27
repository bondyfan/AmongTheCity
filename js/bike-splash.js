import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { BIKES } from './bikemodel.js';
import { GroundContact } from './ground-contact.js';
import { basin, filmDepth } from './puddles.js';
import { drawdown, poolDepth } from './rain-pools.js';
import { snowCover } from './snow-contact.js';
import { rng } from './seeded.js';

const LIMIT = 640;

function batch(scene) {
  const g = new InstancedBufferGeometry().copy(new PlaneGeometry());
  for (const [key, size] of [['centre',3], ['motion',4], ['color',4], ['ripple',1]]) {
    g.setAttribute(key, new InstancedBufferAttribute(new Float32Array(LIMIT*size), size));
  }
  const mesh = new Mesh(g, new MeshLambertMaterial({transparent:true, depthWrite:false, vertexColors:true}));
  mesh.name = 'bike-splash';
  mesh.userData.wheelSpray = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return mesh;
}

export class BikeSplash {
  constructor(scene) {
    this.scene = scene;
    this.tracks = new WeakMap();
    this.random = rng(41772);
    this.particles = [];
    this.point = {};
    this.deck = {road:false};
    this.frame = this.n = 0;
  }

  update(dt, world, eye, climate, low, bikes, riders, routes) {
    this.frame++;
    if (!climate) {
      this.n = 0;
      if (this.mesh) {
        this.mesh.visible = false;
        this.mesh.geometry.instanceCount = 0;
      }
      return;
    }
    if (!(dt > 0)) return;
    for (let i=0; i<this.n; i++) this.particles[i].age += dt;
    this.loss = drawdown(climate);
    this.low = low;
    this.range = low ? 10 : 22;
    if (dt <= .2) {
      if (bikes.active) this.visit(bikes.active, dt, world, eye, climate, true);
      for (const peer of bikes.room.taken.values()) {
        if (peer.near && peer.cycle) this.visit(peer.cycle, dt, world, eye, climate, false);
      }
      if (riders) for (const b of riders) this.visit(b, dt, world, eye, climate, false);
      if (routes) for (const b of routes) if (b.bike) this.visit(b, dt, world, eye, climate, false);
    }
    if (this.n) this.draw();
  }

  visit(b, dt, world, eye, climate, own) {
    const model = BIKES[b.type];
    if (!model || b.air > 0 || b.grounded === false || b.mount || b.far || b.mesh?.visible === false ||
        !Number.isFinite(b.x+b.y+b.z+b.heading+b.scale) || !(b.scale > 0) ||
        (!own && (b.x-eye.x)**2 + (b.z-eye.z)**2 > this.range**2)) return;
    let track = this.tracks.get(b);
    if (!track) {
      track = { contact:new GroundContact(), wheels:[{},{}] };
      this.tracks.set(b, track);
    }
    // Remote bikes interpolate their pose without a velocity field. Derive
    // motion from displacement, ignoring parked frames and network snaps.
    const distance = Math.hypot(b.x-track.x, b.z-track.z);
    const speed = Math.min(distance/dt, b.v ?? Infinity);
    const moving = track.frame === this.frame-1 && track.id === b.id && speed > .42 &&
      distance <= .06 + dt*Math.min(24, speed*1.6) && Math.abs(b.y-track.y) < .14+distance*.48 &&
      Math.cos(b.heading-track.h) > .9;
    track.x=b.x; track.y=b.y; track.z=b.z; track.h=b.heading; track.frame=this.frame; track.id=b.id;
    const fx=-Math.sin(b.heading), fz=-Math.cos(b.heading), pitch=b.pitch || 0;
    let prepared = false;
    for (let i=0; i<2; i++) {
      const w=track.wheels[i];
      const d=(i ? model.rearF : model.frontF)*b.scale;
      const x=b.x+fx*d*Math.cos(pitch), z=b.z+fz*d*Math.cos(pitch), y=b.y+d*Math.sin(pitch);
      const dx=x-w.x, dz=z-w.z, dy=y-w.y;
      w.x=x; w.z=z; w.y=y;
      if (!moving) {
        w.wet=false;
        continue;
      }
      const travel=Math.hypot(dx,dz);
      if (!(travel > .001) || travel>distance+.36) {
        w.wet=false;
        continue;
      }
      // Sweep each patch independently. A front wheel can already be on
      // dry stone while the rear one is entering a shallow pool.
      const steps=Math.ceil(travel/(own ? .11 : .2));
      for (let j=1; j<=steps; j++) {
        const back=1-j/steps, px=x-dx*back, pz=z-dz*back, py=y-dy*back;
        const level=basin(px,pz,climate.wet);
        const water=poolDepth(world,px,pz,py,this.loss,own);
        let depth=0;
        const p=this.point;
        if (water || level+.09>.552) {
          if (!prepared) {
            track.contact.prepare(world,b.x,b.z,dt);
            prepared=true;
          }
          // surfaceY follows motor roads, so on a footbridge it can pick
          // the riverbed. Search the visible triangles at tyre height.
          this.deck.y=py;
          if (track.contact.read(p,world,b,px,pz,this.deck,false) && p.surveyed && !p.onWater && Math.abs(p.y-py)<.075) {
            const cover=snowCover(climate.snow,px,pz,p);
            if (cover<.35) depth=Math.max(filmDepth(level,p,climate.wet,cover),Math.min(1,water*18));
          }
        }
        if (depth < (w.wet ? .08 : .16)) {
          w.wet=false;
          continue;
        }
        if (!w.wet) {
          w.wet=true;
          w.pairs=own ? 3 : 1;
          w.toRing=0;
        }
        const force=Math.sqrt(depth)*Math.min(1,speed/8)**.65*(1+.45*Math.min(1,water/.15));
        const density=(own ? 37 : 15)*(this.low ? .5 : 1)*Math.min(1,10/speed);
        w.pairs += travel/steps*density*force;
        w.toRing -= travel/steps;
        if (w.toRing<=0) {
          this.emit(p,water,force,dt*back,0,0,0);
          w.toRing=(own ? .22 : .39)+.12*this.random();
        }
        while (w.pairs>=1) {
          w.pairs--;
          for (let side=-1; side<=1; side+=2) {
            this.emit(p,water,force,dt*back,dx/travel,dz/travel,side);
          }
        }
      }
    }
    if (!prepared) track.contact.time-=dt;
  }

  emit(p, water, force, age, dx, dz, side) {
    if (this.n>=LIMIT) return;
    const q=this.particles[this.n++] ??= {}, rand=this.random;
    q.x=p.x; q.y=p.y+water; q.z=p.z; q.age=age;
    q.sx=water ? 0 : p.sx; q.sz=water ? 0 : p.sz;
    q.ring=!side;
    if (!side) {
      q.life=.24+.21*force;
      q.width=.24+.38*force;
      q.alpha=.12+.27*force;
      return;
    }
    // First a short translucent sheet, then individual ballistic beads.
    const sheet=rand()<.26;
    const out=side*(.35+1.85*force)*(.44+.73*rand());
    const along=(rand()-.29)*(sheet ? 4.4 : 2.4)*force;
    q.vx=dx*along-dz*out; q.vz=dz*along+dx*out;
    q.vy=(.23+1.44*force)*(.35+.72*rand())*(sheet ? .68 : 1);
    q.life=(sheet ? .07 : .14)+force*(sheet ? .065 : .19);
    q.width=(sheet ? -.058-.056*rand() : .005+.012*rand())*(.63+.52*force);
    q.alpha=(sheet ? .44 : .90)*Math.min(1,.35+force);
  }

  draw() {
    const mesh=this.mesh ??= batch(this.scene);
    const {centre,motion,color,ripple}=mesh.geometry.attributes;
    for (let i=0; i<this.n;) {
      const q=this.particles[i], t=q.age, u=t/q.life;
      const lift=q.ring ? 0 : .018+t*(q.vy-4.905*t-q.sx*q.vx-q.sz*q.vz);
      if (u>=1 || lift<0) {
        this.particles[i]=this.particles[--this.n];
        this.particles[this.n]=q;
        continue;
      }
      ripple.setX(i,+q.ring);
      if (q.ring) {
        centre.setXYZ(i,q.x,q.y+.009,q.z);
        motion.setXYZW(i,q.sx,q.sz,0,.08+q.width*u*(1.55-.55*u));
        color.setXYZW(i,.73,.88,1,q.alpha*(1-u)**1.4);
      } else {
        centre.setXYZ(i,q.x+t*q.vx,q.y+.018+t*(q.vy-4.905*t),q.z+t*q.vz);
        motion.setXYZW(i,q.vx,q.vy-9.81*t,q.vz,q.width*(q.width<0 ? 1+.8*u : 1-.36*u));
        color.setXYZW(i,.85,1.04,1.18,q.alpha*(1-u*u));
      }
      i++;
    }
    mesh.geometry.instanceCount=this.n;
    mesh.visible=this.n>0;
  }
}
