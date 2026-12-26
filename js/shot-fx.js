import * as THREE from 'three';
import { strikeSound } from './shot-sound.js';
import { pistolCase, pistolFlash } from './first-person/pistol-flash.js';

const axis = new THREE.Vector3(0,1,0);
const dot = new THREE.SphereGeometry(1,8,6);
const streak = new THREE.CylinderGeometry(.42,1,1,6);
const brass = new THREE.CylinderGeometry(.006,.006,.023,7);
const plume = pistolFlash(), casing = pistolCase();
const chip = new THREE.OctahedronGeometry(1);
// Thin asymmetric splinters with a bright cut edge. All bursts share these
// shapes and use the particle slots already reserved for bullet fragments.
const splinters=[.15,.42,.78].map(t=>{
  const g=new THREE.BufferGeometry();
  const a=[-.48,-.74,0], b=[.52,-.65+t,0], c=[t-.61,1,0];
  const edge=[c[0]+.055,c[1]-.1,.04];
  g.setAttribute('position',new THREE.Float32BufferAttribute([...a,...b,...c,...c,...b,...a,
    ...b,...edge,...c,...c,...edge,...b],3));
  return g;
});

const ring = new THREE.RingGeometry(.74,1,16);
const scar = new THREE.CircleGeometry(1,9);
// A chipped ring and tapered radial cracks in a single draw. The
// laminated glass on a car retains the hit while a loose pane falls out.
function crackedGlass() {
  const shape = new THREE.Shape();
  for (let i=0;i<36;i++) {
    const t = i*Math.PI/18;
    const r = i%3 === 1 ? .63+.35*Math.sin(13*t) : .16+.04*Math.cos(7*t);
    const x = Math.cos(t)*r, y = Math.sin(t)*r;
    if (i) shape.lineTo(x,y);
    else shape.moveTo(x,y);
  }
  const hole = new THREE.Path();
  hole.absarc(0,0,.085,0,2*Math.PI,true);
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}
const cracks = crackedGlass();
const front = new THREE.Vector3(0,0,1);
const normal = new THREE.Vector3();
const profiles = {
  // fragment, mark, radius in metres, dust, launch speed
  metal: [0xffba57,0x120e0c,.019,null,4.4],
  glass: [0xc1f2ff,0xb6cfda,.094,null,2.1],
  wood: [0xcc9157,0x452619,.029,0xb98857,2],
  concrete: [0xbdb9ae,0x4e4b45,.037,0xcac6bd,2.3],
  brick: [0xb55d3c,0x582e20,.04,0xc27555,2],
  asphalt: [0x726d65,0x201e1c,.031,0x888682,1.8],
  water: [0xa7deff,0xc9f0ff,.12,null,3.8],
  snow: [0xf8fdff,0x8192a3,.058,0xf5fbff,1.7],
  earth: [0x765034,0x403122,.046,0x9a8060,2.4],
  rubber: [0x282625,0x070709,.015,null,1.1],
};

export class ShotFx {
  constructor(scene, dust) {
    this.dust = dust;
    this.marks = 0;
    this.scene = scene;
    this.pool = [];
    this.cursor = 0;
  }
  spawn(geometry, p, color, ttl, hot = false) {
    const i = geometry === scar || geometry === ring || geometry === cracks ? 56+this.marks++%24 : this.cursor++%56;
    let r = this.pool[i];
    if (!r) {
      const m = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}));
      this.scene.add(m);
      r = this.pool[i] = {m,v:new THREE.Vector3()};
    }
    const {m,v} = r;
    r.anchor = null;
    r.spin = 0;
    m.geometry = geometry;
    const colored = !!geometry.attributes.color;
    if (m.material.vertexColors !== colored) {
      m.material.vertexColors = colored;
      m.material.needsUpdate = true;
    }
    m.position.copy(p);
    m.rotation.set(0,0,0);
    m.visible = true;
    m.material.color.setHex(color).multiplyScalar(hot ? 3 : 1);
    m.material.opacity = 1;
    m.material.blending = hot ? THREE.AdditiveBlending : THREE.NormalBlending;
    r.life = r.ttl = ttl;
    v.set(0,0,0);
    return r;
  }

  fire(start,end,auto,yaw,scoped=false,viewPistol=false) {
    const dir = new THREE.Vector3().subVectors(end,start), len = dir.length();
    if (len < .025) return;
    dir.normalize();
    const line = this.spawn(streak,start,0xffcd6b,viewPistol ? .041 : .065,true).m;
    line.position.addScaledVector(dir,len/2);
    const width = viewPistol ? .00135 : .008;
    line.scale.set(width,len,width);
    if (viewPistol) line.material.color.multiplyScalar(.28);
    line.quaternion.setFromUnitVectors(axis,dir);
    const flash = viewPistol ? this.spawn(plume,start,0xffffff,.049,true).m : this.spawn(dot,start,0xffa52f,.065,true).m;
    if (viewPistol) flash.scale.set(1,Math.min(1,len/.2),1);
    else flash.scale.set(.062,.21,.062);
    flash.quaternion.copy(line.quaternion);
    if (viewPistol) flash.rotateY(this.cursor * 2.4);
    // The local casing is behind the objective. Only the tracer and muzzle flash enter the scope.
    if (scoped) return;
    const shell = viewPistol ? this.spawn(casing,start,0xffffff,.46) : this.spawn(brass,start,0xe3aa52,.46);
    shell.m.position.addScaledVector(dir,auto ? -.48 : -.15);
    shell.m.scale.setScalar(1);
    shell.v.set(1.7*Math.cos(yaw),1+Math.random(),-1.7*Math.sin(yaw));
  }

  impact(hit, melee) {
    const {point:p,material,direction:d,anchor} = hit;
    const [color,ink,radius,dust,speed] = profiles[material] ?? profiles.concrete;
    const metal = material === 'metal', glass = material === 'glass', water = material === 'water';
    strikeSound(hit,melee);
    normal.copy(hit.normal ?? d);
    if (normal.dot(d)>0) normal.negate();
    if (dust != null) this.dust?.puff(p.x,p.y,p.z,.046,.33,.41,.38,dust,normal.x,.4,normal.z);
    const burst = hit.paneStage===3;
    const count = burst ? 29 : hit.paneStage ? 3 : melee ? 3 : glass || water ? 10 : 5;
    for (let i=0;i<count;i++) {
      const spark = metal && i<4;
      const r = this.spawn(burst ? splinters[i%3] : chip,p,spark ? color : metal ? 0x665f55 : color,
        (burst ? .61 : spark ? .08 : .22)+Math.random()*.15,spark);
      const size = burst ? .018+Math.random()*.058 : .006+Math.random()*.015;
      r.m.scale.set(size, size*(spark ? 4 : material === 'wood' ? 2.8 : 1), glass ? .003 : size);
      if (burst) {
        const b=hit.glass??hit.object?.box;
        if (b) {
          const u=(Math.random()*2-1)*b.hx;
          r.m.position.set(b.x+u*Math.cos(b.yaw),b.y+(Math.random()*2-1)*b.hy,b.z-u*Math.sin(b.yaw));
        }
        r.m.scale.set(size*(.6+Math.random()),size*(.52+1.15*Math.random()),size*.3);
        r.m.rotation.set(Math.random()*2,Math.random()*3,Math.random()*6.28);
        r.m.material.color.setHex(i%4 ? 0xb9d3dc : 0xf8ffff);
        r.m.material.opacity=.24+Math.random()*.42;
        r.spin=(i%2 ? -1 : 1)*(5+Math.random()*16);
        r.v.set(Math.random()*2-1,Math.random()*1.8-1,Math.random()*2-1).addScaledVector(d,Math.random()*2);
        continue;
      }
      r.v.set(Math.random()-.5,Math.random()-.46,Math.random()-.5);
      r.v.addScaledVector(normal,.65-r.v.dot(normal)).multiplyScalar(speed*(.6+Math.random()));
    }
    if (hit.paneStage || melee || hit.kind === 'light' || hit.part === 'tyre' || hit.part === 'lamp' || hit.object?.box?.dead) return;
    const mark = this.spawn(water ? ring : glass ? cracks : scar,p,ink,water ? .55 : 14);
    mark.m.scale.setScalar(radius);
    mark.m.position.addScaledVector(normal,.005);
    mark.m.quaternion.setFromUnitVectors(front,normal);
    if (glass) mark.m.rotateZ(Math.random()*Math.PI*2);
    if (anchor) {
      // Transform with the part, including a door or a spinning rim. Keep
      // the bounded pool in the scene so the marks never join a car pool.
      mark.anchor = anchor;
      mark.local ??= new THREE.Vector3();
      mark.rot ??= new THREE.Quaternion();
      anchor.worldToLocal(mark.local.copy(mark.m.position));
      anchor.getWorldQuaternion(mark.rot).invert().multiply(mark.m.quaternion);
    }
  }

  dispose() {
    // Geometries are shared across shooters. Each slot owns its material.
    for (const r of this.pool) {
      if (!r) continue;
      r.m.removeFromParent();
      r.m.material.dispose();
    }
    this.pool.length = 0;
  }

  update(dt) {
    for (const r of this.pool) {
      if (!r?.m.visible) continue;
      r.life -= dt;
      if (r.life <= 0) { r.m.visible = false; r.anchor = null; continue; }
      if (r.anchor) {
        let parent = r.anchor;
        while (parent?.visible && parent !== this.scene) parent = parent.parent;
        if (parent !== this.scene) { r.life = 0; r.m.visible = false; r.anchor = null; continue; }
        r.anchor.localToWorld(r.m.position.copy(r.local));
        r.anchor.getWorldQuaternion(r.m.quaternion).multiply(r.rot);
      }
      if (r.m.geometry === ring) r.m.scale.setScalar(.05+.72*(r.ttl-r.life));
      r.m.material.opacity = Math.min(1,r.life/r.ttl*1.35);
      if (r.spin) {
        const a=r.m.rotation;
        a.x+=r.spin*dt;
        a.y+=r.spin*.37*dt;
        a.z+=r.spin*.71*dt;
        const glint=Math.abs(Math.cos(a.y)*Math.sin(a.x));
        r.m.material.opacity*=.26+.66*glint**6;
      }
      if (r.spin || r.m.geometry === chip || r.m.geometry === brass || r.m.geometry === casing) {
        r.m.position.addScaledVector(r.v,dt);
        r.v.y -= 9.81*dt;
        if (!r.spin) {
          r.m.rotation.x += 21*dt;
          r.m.rotation.z += 13*dt;
        }
      }
    }
  }
}
