import * as THREE from 'three';
import { tyreFoot } from './tyre-footprint.js';
import { offroadWheels } from './offroad-contact.js';
import { SURF } from './surfaces.js';
import { climate } from './climate.js';

const LIMIT = 40;
const hard = new Set([SURF.asphalt,SURF.concrete,SURF.paving,SURF.cobble,SURF.paint,SURF.pavers]);
const pose = new THREE.Object3D(), point = {}, velocity = new THREE.Vector3();
const axis = new THREE.Vector3(0,0,1);
const white = new THREE.Color(3.2,1.8,.47), amber = new THREE.Color(2.4,.28,.015);
const tint = new THREE.Color();

function contact(car,i,world,tyre) {
  if (tyre && (!tyre.grounded || tyre.loose || tyre.onWater || (tyre.id!=null && !hard.has(tyre.id)))) return;
  tyreFoot(point,car,i);
  // A null material is also the dry asphalt fast path. Confirm the deck
  // under this wheel, never infer it from the car's centre.
  const floor = world.surfaceY(point.x,point.z,point.y);
  if (!floor || (!floor.road && !hard.has(tyre?.id)) || !(Math.abs(floor.y-point.y)<.29)) return;
  point.y = floor.y;
  return point;
}

// One bounded instance batch shared by nearby vehicles. No sprites, lights,
// or timer callbacks. Existing sparks cool even if the driver leaves.
export class RimSparks {
  constructor(scene,random=Math.random) {
    this.scene = scene;
    this.random = random;
    this.items = Array.from({length:LIMIT},()=>({}));
    this.count = 0;
  }

  emit(car,world,dt,focus) {
    const f = car.flats;
    const speed = Math.hypot(car.speed,car._lat || 0);
    if (!f || !car.flatTyres || car.air || speed<6 || !world?.surfaceY || climate.snow>.05 ||
        dt<=0 || dt>.2 || (focus && Math.hypot(car.x-focus.x,car.z-focus.z)>58)) return;
    if ((f.sparkWait = (f.sparkWait ?? 0)-dt)>0) return;
    const rnd = this.random, intensity = Math.min(1,speed/36);
    f.sparkWait = (.24+.36*rnd())/(.45+intensity+.09*f.count);
    const wheels = offroadWheels(car);
    const n = car._tr ? 10 : 4;
    const start = Math.floor(rnd()*n);
    for (let j=0;j<n;j++) {
      const i = (start+j)%n;
      if (!(car.flatTyres & (1<<i))) continue;
      const side = i%2 ? 1 : -1;
      const load = Math.min(1,.68-(car._aLat || 0)*side*.043+
        (car._aLong || 0)*(i<2 ? -.04 : .04));
      if (load<.18 || rnd()>load+.15) continue;
      const p = contact(car,i,world,wheels[i]);
      if (!p) continue;
      const s = Math.sin(car.heading), c = Math.cos(car.heading);
      const vx = -s*car.speed+c*(car._lat || 0), vz = -c*car.speed-s*(car._lat || 0);
      const pieces = 2+Math.floor(intensity*load*7);
      for (let k=0;k<pieces && this.count<LIMIT;k++) {
        const a = this.items[this.count++];
        const fan = side*(1.4+rnd()*3.6), drift = -.055+rnd()*.28;
        a.x = p.x; a.z = p.z; a.y = p.y+.035;
        // Distribute a short scrape along the path travelled this step.
        // A single clump at the wheel centre is entirely hidden by rubber.
        a.lead = k/(pieces-1)*Math.min(dt,.037);
        a.travelX = vx*a.lead;
        a.travelZ = vz*a.lead;
        a.vx = vx*drift+c*fan;
        a.vz = vz*drift-s*fan;
        a.vy = .85+2*rnd();
        a.age = 0;
        a.life = .105+.14*rnd();
        a.length = .08+.19*intensity*rnd();
      }
      break;
    }
  }

  step(dt) {
    if (!this.count) return;
    if (!this.mesh) {
      const mat = new THREE.MeshBasicMaterial({toneMapped:false});
      this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),mat,LIMIT);
      this.mesh.name = 'Rim sparks';
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    const mesh = this.mesh, first = this.items[0];
    const origin = mesh.position.set(first.x,first.y,first.z);
    for (let i=0;i<this.count;) {
      const a = this.items[i];
      if (a.lead) {
        a.age = a.lead;
        a.x += a.vx*a.lead-a.travelX;
        a.z += a.vz*a.lead-a.travelZ;
        a.y += (a.vy-4.905*a.lead)*a.lead;
        a.vy -= 9.81*a.lead;
        a.lead = 0;
      }
      if (a.age>=a.life) {
        this.items[i] = this.items[--this.count];
        this.items[this.count] = a;
        continue;
      }
      const t = a.age/a.life;
      pose.position.set(a.x-origin.x,a.y-origin.y,a.z-origin.z);
      pose.quaternion.setFromUnitVectors(axis,velocity.set(a.vx,a.vy,a.vz).normalize());
      pose.scale.set(.021,.021,a.length*.5).multiplyScalar(1-.68*t);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      mesh.setColorAt(i,tint.copy(white).lerp(amber,t));
      a.x += a.vx*dt; a.z += a.vz*dt;
      a.y += (a.vy-4.905*dt)*dt;
      a.vy -= 9.81*dt;
      a.age += dt;
      i++;
    }
    mesh.count = this.count;
    mesh.visible = !!this.count;
    if (mesh.visible) mesh.instanceColor.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.count = 0;
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = null;
  }
}
