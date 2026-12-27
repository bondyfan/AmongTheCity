import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { rng } from './seeded.js';
import { SOUND_RANGE, SPRINKLER_SOUND, SWEEP_SECONDS, startSprinkler } from './lawn-sound.js';
import { wateringSeason, waterPressure } from './lawn-sprinkler.js';
import { audioGraph, cachedSound, panAt, warmSounds } from './audio.js';

const NOZZLES=11, PER_JET=180, HEADS=2, LIMIT=NOZZLES*PER_JET*HEADS;
const FLIGHT=SWEEP_SECONDS/4;
const omega=2*Math.PI/SWEEP_SECONDS;

// Reuse the WebGPU spray pass. It stretches a droplet along its projected
// velocity and interprets negative widths as fine, translucent mist.
function sprayMesh() {
  const g=new InstancedBufferGeometry().copy(new PlaneGeometry());
  for (const [name,n] of [['centre',3],['motion',4],['color',4]]) {
    g.setAttribute(name,new InstancedBufferAttribute(new Float32Array(LIMIT*n),n));
  }
  const m=new MeshLambertMaterial({transparent:true,depthWrite:false,vertexColors:true});
  const mesh=new Mesh(g,m);
  mesh.name='lawn-spray';
  mesh.userData.wheelSpray=true;
  mesh.renderOrder=5;
  mesh.frustumCulled=false;
  return mesh;
}

function drops() {
  const random=rng(0x71a44);
  return Array.from({length:NOZZLES*PER_JET},(_,i)=>{
    const mist=random()<.1, scatter=mist ? .48 : .018+.33*random()**5;
    return {
      start:(i%PER_JET+random()*.72)/PER_JET*FLIGHT,
      dx:(random()-.5)*scatter, dy:(random()-.5)*scatter*1.45, dz:(random()-.5)*scatter,
      size:mist ? -(.095+.16*random()) : .011+.011*random(),
      light:.72+random()**4*1.18, opacity:mist ? .19 : .47+random()*.47,
    };
  });
}

// Sample the angle when the water left the tube. Water already in flight
// keeps its momentum as the head reverses. Accelerations are in metres/s².
function spray(g,particles,site,phase,pressure,wind,distance) {
  const {x,y,z,nx,nz,sx,sz,radius}=site;
  const {centre,motion,color}=g.attributes;
  const scale=Math.sqrt(radius/4.7)*pressure;
  const stride=distance<20 ? 1 : distance<34 ? 2 : 4;
  const fade=Math.min(1,(48-distance)/10)*pressure;
  let n=g.instanceCount;
  for (let j=0;j<NOZZLES;j++) {
    const u=j*2/(NOZZLES-1)-1;
    const tube=.185*u;
    for (let i=0;i<PER_JET;i+=stride) {
      const p=particles[j*PER_JET+i];
      const t=(phase+p.start)%FLIGHT;
      const sweep=Math.cos(omega*(phase-t));
      const height=(5.58-.52*u*u-.36*sweep*sweep+p.dy)*scale;
      const h=.214+(height-4.905*t)*t;
      if (h<-.56) continue;
      const along=(2.91*u+p.dx)*scale;
      const forward=(2.09*sweep+p.dz)*scale;
      const vx=nx*forward-nz*along, vz=nz*forward+nx*along;
      const mist=p.size<0;
      const drift=wind*t*t*(mist ? .29 : .12);
      const dx=-tube*nz+vx*t+drift, dz=tube*nx+vz*t+drift*.36;
      const above=h-dx*sx-dz*sz;
      if (above<.055) continue;
      const size=p.size*(mist ? .28+t : 1-.22*t)*Math.sqrt(stride);
      const opacity=fade*p.opacity*Math.min(1,(above-.055)*6)*(mist ? Math.min(1,t*3) : 1);
      const light=p.light;
      centre.setXYZ(n,x+dx,y+h,z+dz);
      motion.setXYZW(n,vx,height-9.81*t,vz,size);
      color.setXYZW(n,.82*light,.94*light,light,opacity);
      n++;
    }
  }
  g.instanceCount=n;
}

export class LawnSpray {
  voices=new Map();

  update(world,ears,climate,minute,time,audible) {
    if (!wateringSeason(climate)) return this.stop();
    let active;
    for (const item of world.gardens.live.values()) {
      const s=item.plan.sprinkler;
      if (!s || !item.remove) continue;
      const pressure=waterPressure(s.seed,minute);
      if (!pressure) continue;
      const distance=Math.hypot(s.x-ears.x,s.z-ears.z);
      if (distance<48) (active??=[]).push({s,distance,pressure});
    }
    if (!active) return this.stop();
    active.sort((a,b)=>a.distance-b.distance);
    if (active.length>HEADS) active.length=HEADS;
    const mesh=this.mesh??=sprayMesh();
    this.particles??=drops();
    if (!mesh.parent) world.scene.add(mesh);
    const g=mesh.geometry;
    g.instanceCount=0;
    const graph=audible && audioGraph();
    for (const [s,v] of this.voices) {
      if (graph && active.some(a=>a.s===s && a.distance<SOUND_RANGE)) continue;
      v.stop();
      this.voices.delete(s);
    }
    for (const {s,distance,pressure} of active) {
      const phase=(time+(s.seed%5000)/1000)%SWEEP_SECONDS;
      spray(g,this.particles,s,phase,pressure,climate.wind,distance);
      if (!graph || distance>=SOUND_RANGE) continue;
      if (!this.voices.has(s)) {
        // Check range and phase again on the next frame after the sample loads.
        const buffer=cachedSound(SPRINKLER_SOUND);
        if (buffer===undefined) warmSounds([SPRINKLER_SOUND]);
        if (!buffer) continue;
        this.voices.set(s,startSprinkler(graph,phase,buffer));
      }
      const reach=.65*Math.cos((phase-.48)*omega);
      this.voices.get(s).move(distance,panAt(s.x+s.nx*reach,s.z+s.nz*reach),pressure);
    }
  }

  stop() {
    if (!this.mesh?.parent && !this.voices.size) return;
    this.mesh?.removeFromParent();
    for (const voice of this.voices.values()) voice.stop();
    this.voices.clear();
  }
}
