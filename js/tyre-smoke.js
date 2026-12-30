import * as T from 'three';
import { smooth } from './ground-contact.js';

// Only sliding rubber on a hard surface contributes. In particular a
// straight handbrake stop has a high slipR but no powered sideways travel.
export function driftScrub(car) {
  if (!(car?.driftPower > 0) || (car.kind !== 'silvia' && car.kind !== 'rx7') ||
      car.air || car.sinking || car.flats?.count || !(car.slipR > 2)) return 0;
  const lateral = Math.abs(car._lat || 0);
  const speed = car.vGround ?? Math.hypot(car.speed,lateral);
  const spin = car._drift?.spin ?? 0;
  const shear = Math.max(smooth(.2, .62, lateral / Math.max(6,speed)), smooth(4, 17, spin));
  return car.driftPower * smooth(2, 10, car.slipR) * shear;
}

export function rubberContact(w) {
  return w?.grounded && !w.onWater && !w.loose && w.load !== 0 && w.slip > .18;
}

// One WebGPU volume batch. The renderer generates the bounds of each puff.
// The two rear contact histories stay in double precision until packing.
const LIMIT = 144;
function batch(scene) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3));
  for (const [name,n] of [['centre',3],['spread',2],['ground',3],['color',4],['swirl',4]])
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(LIMIT*n),n));
  const m = new T.MeshLambertMaterial({transparent:true,depthWrite:false,vertexColors:true});
  const mesh = new T.Mesh(g,m);
  mesh.name = 'drift-tyre-smoke';
  mesh.userData.wheelSpray = {pose:new T.Vector4(), halfSize:new T.Vector2(), air:new T.Vector3()};
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  g.instanceCount = 0;
  scene.add(mesh);
  return mesh;
}

export class TyreSmoke {
  constructor(scene) {
    this.scene = scene;
    this.n = 0;
    this.seed = 713;
    this.rear = [{},{}];
  }

  random() {
    return (this.seed = Math.imul(this.seed,1664525)+1013904223 >>> 0) / 4294967296;
  }

  step(dt, car, contacts, paths, climate, world) {
    if (!(dt>0)) return;
    const scrub = driftScrub(car);
    if (!scrub && !this.n && !this.car) return;
    const jump = this.world !== world || dt>.21 || (this.car === car && car &&
      Math.hypot(car.x-this.x,car.z-this.z) > Math.min(7,.54+car.vGround*dt*1.8));
    if (jump) this.n=0;
    const reset = jump || this.car !== car;
    this.world=world;
    this.car=car && (scrub || this.n) ? car : null;
    const wet = smooth(.22,.96,climate.wet-.43*climate.snow);
    const rx = car ? Math.cos(car.heading) : 0, rz = car ? -Math.sin(car.heading) : 0;
    if (car) { this.x=car.x; this.z=car.z; }
    for (let i=0;i<2;i++) {
      const w=this.rear[i], p=contacts[i+2], path=paths[i+2];
      if (!scrub || !rubberContact(p) || !path.live || !path.load || dt>.21) {
        w.live=false;
        w.heat=0;
        continue;
      }
      if (reset || !w.live || path.start) {
        w.x=p.x; w.y=p.y; w.z=p.z; w.heat=0; w.credit=w.steam=w.curl=0;
        w.dx=null;
        w.live=true;
        continue;
      }
      const dx=p.x-w.x, dy=p.y-w.y, dz=p.z-w.z;
      w.dx=dx; w.dy=dy; w.dz=dz;
      // The tread covers ground even when the front brakes hold the body.
      // Keep birth positions tied to the contact, never to wheel revolutions.
      const d=Math.max(Math.hypot(dx,dz), (car._drift?.spin ?? 0)*dt*.68);
      const shear=scrub*Math.min(1,Math.sqrt(path.load))*smooth(2,9,d/dt);
      w.heat+=(shear-w.heat)*(1-Math.exp(-dt/.29));
      // Sample the swept tyre path. At low frame rates several knots may
      // leave one contact during a tick, each with a different birth time.
      const hot=smooth(.08,.86,w.heat)*Math.sqrt(shear);
      if (hot>0) {
        const side=i ? 1 : -1;
        const amount=Math.min(36*dt,d*1.95)*Math.sqrt(hot);
        // The upwind tyre overtakes its free wake in a few milliseconds
        // at full lock. The spinning tread traps a smaller, faster eddy
        // at the outer shoulder before releasing it into the crossflow.
        const curl=Math.min(32*dt,d*2.35)*Math.sqrt(hot);
        w.curl+=curl;
        while (w.curl>=1) {
          w.curl-=1;
          this.emit(p,dx,dy,dz,w.curl/curl,dt,rx,rz,side,hot*(1-.23*wet),false,w);
        }
        const rubber=amount*(1-.36*wet), vapour=amount*.9*wet;
        w.credit+=rubber;
        w.steam+=vapour;
        while (w.credit>=1) {
          w.credit-=1;
          this.emit(p,dx,dy,dz,w.credit/rubber,dt,rx,rz,side,hot*(1-.51*wet),false);
        }
        while (w.steam>=1) {
          w.steam-=1;
          this.emit(p,dx,dy,dz,w.steam/vapour,dt,rx,rz,side,hot*wet,true);
        }
      }
      w.x=p.x; w.y=p.y; w.z=p.z;
    }
    if (!this.mesh) return;
    const {pose,halfSize,air}=this.mesh.userData.wheelSpray;
    // Transport a common turbulence field with the wake. Overlapping puffs
    // can now form one rolling edge without losing their individual motion.
    const still=car ? 1-smooth(.5,11,car.vGround ?? Math.hypot(car.speed,car._lat || 0)) : 0;
    if (car && (reset || !this.flowing)) air.set(car.x,car.y ?? 0,car.z);
    air.x+=(1.64*climate.wind-1.22*rz*still)*dt;
    air.z+=(.58*climate.wind+1.22*rx*still)*dt;
    air.y+=1.05*dt;
    if (car) {
      pose.set(car.x,car.z,rx,rz);
      halfSize.set(.41*car.wid,.46*car.len);
    } else halfSize.set(-1,-1);
    this.advance(dt,climate.wind);
    this.flowing=this.n>0;
  }

  emit(p,dx,dy,dz,f,dt,rx,rz,side,energy,steam,wheel=null) {
    if (this.n===LIMIT) return;
    if (!this.mesh) {
      this.mesh=batch(this.scene);
      this.pool=Array.from({length:LIMIT},()=>({}));
    }
    const q=this.pool[this.n++];
    q.wheel=wheel;
    // At low road speed the same air would collect every new puff.
    // The spinning tread pumps it aft while the hot core rises.
    const still=1-smooth(.5,11,Math.hypot(dx,dz)/dt);
    const kick=(wheel ? .55+this.random()*2.3 : 1.6+this.random()*2.2)*(1+still*.72);
    const lateral=side*(wheel ? .35+1.2*this.random() : .6+1.6*this.random());
    // The tread throws material aft, but the air entrained in the wake
    // carries some of the tyre's ground velocity through the first curl.
    const carry=wheel ? 0 : (.08+.18*this.random())/dt;
    q.vx=dx*carry-rz*kick+rx*lateral;
    q.vz=dz*carry+rx*kick+rz*lateral;
    q.vy=(wheel ? 1.93 : steam ? 1.28 : 1.04)*(.65+.85*this.random())*(1+.22*still);
    const shoulder=side*(wheel ? .18 : .064);
    q.x=p.x-f*dx+rx*shoulder;
    q.z=p.z-f*dz+rz*shoulder;
    q.floor=p.y-f*dy;
    q.sx=p.sx || 0; q.sz=p.sz || 0;
    q.y=q.floor+.075;
    q.age=-(1-f)*dt;
    q.life=(wheel ? .34 : steam ? .61 : 1.21)*(.8+.41*this.random());
    q.growth=wheel ? 1.26 : steam ? 1.98 : 3.34;
    q.scale=(wheel ? .82 : steam ? 1.06 : 1)*(.78+.46*this.random());
    const dilution=1-still*(wheel ? .76 : .44);
    q.alpha=(wheel ? .39 : steam ? .51 : .49)*energy*(.78+.36*this.random())*dilution;
    q.seed=this.random()*67;
    q.spin=side*(.85+1.7*this.random())*(wheel ? 3.5 : 1);
    q.steam=steam;
  }

  advance(dt,wind) {
    const g=this.mesh.geometry;
    const {centre,spread,ground,color,swirl}=g.attributes;
    for (let i=0;i<this.n;) {
      const q=this.pool[i];
      const h=dt+Math.min(0,q.age);
      q.age+=dt;
      if (q.age>=q.life) {
        this.pool[i]=this.pool[--this.n]; this.pool[this.n]=q;
        continue;
      }
      const t=q.age/q.life, phase=q.seed+q.spin*q.age;
      const u=Math.cos(phase), v=Math.sin(phase);
      const drag=1-Math.exp(-3.9*h);
      if (q.wheel) {
        const w=q.wheel;
        if (w.live && w.dx!=null) {
          const carry=h/dt*(1-smooth(.42,.85,t));
          q.x+=w.dx*carry; q.z+=w.dz*carry;
          q.floor+=w.dy*carry; q.y+=w.dy*carry;
        } else q.wheel=null;
      }
      q.vx+=(1.64*wind+.67*u-q.vx)*drag;
      q.vz+=(.58*wind+.67*v-q.vz)*drag;
      q.x+=q.vx*h; q.z+=q.vz*h;
      q.floor+=(q.sx*q.vx+q.sz*q.vz)*h;
      q.y=Math.max(q.floor+.05,q.y+(q.vy+.38*v-.42*t)*h);
      const size=q.scale*(.47+q.growth*(1-(1-t)*(1-t)));
      const fade=q.alpha*(1-smooth(.06,1,t)) / (1+1.8*t);
      centre.setXYZ(i,q.x,q.y,q.z);
      ground.setXYZ(i,q.y-q.floor,q.sx,q.sz);
      spread.setXY(i,size*1.11,size*.91);
      swirl.setXYZW(i,u,v,q.seed,t);
      if (q.steam) color.setXYZW(i,.73,.81,.89,fade);
      else color.setXYZW(i,.68,.69,.71,fade);
      i++;
    }
    g.instanceCount=this.n;
    this.mesh.visible=this.n>0;
  }

  dispose() {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
