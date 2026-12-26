import * as T from 'three';
import { SURF } from './surfaces.js';
import { smooth } from './ground-contact.js';
import { looseSoil } from './tyre-imprint.js';
import { lampDirectPatch } from './lampmap.js';

const LIMIT = 144;
const CUT = 0, SOD = 1, CLOD = 2;
const pose = new T.Object3D();

// Opaque, lit fragments use the regular instance path on both renderers.
// The root ball and its tuft tumble together. Dimensions are in metres.
function batch(kind) {
  const vertices = [], colors = [];
  function face(a,b,c,r,g,b0) {
    vertices.push(...a,...b,...c);
    for (let i=0;i<3;i++) colors.push(r,g,b0);
  }
  function blade(x,z,dx,dz,h,w) {
    const a=[x-w,0,z], b=[x+w,0,z], c=[x+.36*dx,h*.62,z+.27*dz];
    const d=[x+dx,h,z+dz], e=[c[0]+w,c[1],c[2]+.006];
    face(a,b,c,.63,.69,.52);
    face(c,b,e,.87,.94,.75);
    face(c,e,d,1.3,1.22,1.04);
  }
  if (kind===CUT) {
    blade(-.014,0,.043,.027,.107,.013);
  } else {
    const rim=[[-.055,0,.009],[-.016,.009,.038],[.043,0,.025],[.052,-.007,-.021],[-.026,.009,-.038]];
    const crown=[[-.034,.017,.007],[-.009,.024,.021],[.028,.018,.02],[.037,.013,-.012],[-.008,.026,-.025]];
    const top=[.011,.031,.005], bottom=[-.012,-.034,.003];
    for (let i=0;i<rim.length;i++) {
      const a=rim[i], b=rim[(i+1)%rim.length];
      const k=(kind===SOD ? .54 : 1)*(.78+.14*(i%3));
      if (kind===CLOD) {
        const c=crown[i], d=crown[(i+1)%rim.length];
        face(a,b,c,k,k,k*.8);
        face(b,d,c,k*.83,k*.68,k*.64);
        face(c,d,top,k*1.15,k,k*.76);
      } else face(a,b,top,k,k*.48,k*.79);
      face(b,a,bottom,k*.72,k*(kind===SOD ? .22 : .64),k*.51);
    }
    if (kind===SOD) {
      blade(-.029,0,-.047,.018,.093,.014);
      blade(-.008,.01,.004,-.043,.125,.012);
      blade(.012,-.02,.067,-.024,.084,.013);
      blade(.027,.014,.032,.054,.107,.013);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  if (kind===CLOD) {
    const normal=geo.attributes.normal, v=new T.Vector3(), radial=new T.Vector3();
    for (let i=0;i<normal.count;i++) {
      radial.fromBufferAttribute(geo.attributes.position,i).normalize();
      v.fromBufferAttribute(normal,i).lerp(radial,.62).normalize();
      normal.setXYZ(i,v.x,v.y,v.z);
    }
  }
  const material=new T.MeshStandardMaterial({
    side:T.DoubleSide, vertexColors:true, roughness:kind===CLOD ? .79 : .91,
  });
  material.onBeforeCompile=shader=>lampDirectPatch(shader);
  material.customProgramCacheKey=()=>'tyre-debris';
  const mesh=new T.InstancedMesh(geo,material,LIMIT);
  mesh.name=['tyre-cuttings','tyre-sod','tyre-clods'][kind];
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.setColorAt(0,new T.Color());
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.visible=false;
  mesh.count=0;
  return mesh;
}

export class TyreDebris {
  constructor(scene) {
    this.scene=scene;
    this.paths=Array.from({length:4},()=>({live:false, credit:0}));
    this.n=0;
    this.seed=1793;
  }

  random() {
    return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296;
  }

  step(dt,vehicle,world,contacts,snowMask) {
    if (!(dt>0) || (!vehicle && !this.vehicle && !this.n)) return;
    const bike=contacts.length===2;
    const speed=Math.hypot(vehicle?.v ?? vehicle?.speed ?? 0,vehicle?._lat ?? 0);
    const dist=vehicle ? Math.hypot(vehicle.x-this.x,vehicle.z-this.z) : 0;
    const jump=this.world!==world || dt>.21 || (vehicle && this.vehicle===vehicle &&
      (dist>Math.min(7,.54+speed*dt*1.8) || Math.cos(vehicle.heading-this.heading)<.82 ||
       Math.abs(vehicle.y-this.y)>.6+.6*dist));
    if (jump && this.n) {
      this.n=0;
      for (const mesh of this.meshes) { mesh.count=0; mesh.visible=false; }
    }
    const reset=jump || this.vehicle!==vehicle || this.count!==contacts.length;
    this.vehicle=vehicle;
    this.world=world;
    this.count=contacts.length;
    if (vehicle) {
      this.x=vehicle.x; this.y=vehicle.y; this.z=vehicle.z; this.heading=vehicle.heading;
    }
    for (let i=0;i<4;i++) {
      const w=this.paths[i], p=contacts[i];
      const live=p?.grounded && !vehicle.air && dt<=.21 && !(snowMask & (1<<i));
      w.start=reset || !w.live || !live;
      w.live=!!live;
      if (!live) { w.credit=0; continue; }
      const dx=p.x-w.x, dy=p.y-w.y, dz=p.z-w.z;
      const d=Math.hypot(dx,dz);
      const front=i<(bike ? 1 : 2);
      const transfer=bike ? (vehicle.weight || 0)*4 : (vehicle._bPitch || 0)*5;
      const lateral=bike ? 0 : (vehicle._bRoll || 0)*(i&1 ? -3 : 3);
      w.load=Math.max(0,Math.min(1.6,p.load ?? (1+(front ? -transfer : transfer)+lateral)));
      w.soil=p.id==null || p.id<0 ? Math.max(p.grass,p.mud) : looseSoil(p);
      w.start ||= d>Math.min(7,.63+speed*dt*2) || Math.abs(dy)>.16+.7*d || w.id!==p.id;
      const spin=p.treadSpeed || 0;
      const travel=Math.max(d,Math.abs(spin)*dt);
      if (w.start || !w.soil || travel<.14*dt || !w.load) {
        w.credit=0;
      } else {
        // A locked tyre shears the ground along its path. A spinning one
        // can excavate it even with zero chassis displacement.
        const drive=bike ? (front ? .39 : 1.65+.78*p.slip) : 1;
        const energy=smooth(.14,3,travel/dt)*(.35+.65*smooth(0,19,travel/dt));
        const blades=Math.max(0,p.grass-.5)*(1-p.mud);
        const density=(1.95+1.6*blades+4.5*p.slip+1.6*p.mud)*drive*w.load*(.52+.48*w.soil);
        const rate=bike && !front ? 164 : 92;
        const amount=Math.min(rate*dt,travel*density*energy);
        const n=Math.floor(w.credit+amount);
        w.credit+=amount-n;
        if (n>0) this.scatter(i,p,w,dx,dy,dz,d,spin*dt,energy,bike,n,amount);
      }
      w.x=p.x; w.y=p.y; w.z=p.z; w.id=p.id;
    }
    if (this.n) this.advance(dt);
  }

  scatter(i,p,w,dx,dy,dz,d,roll,energy,bike,n,amount) {
    if (!this.meshes) {
      this.meshes=[batch(CUT),batch(SOD),batch(CLOD)];
      this.scene.add(...this.meshes);
      this.pool=Array.from({length:LIMIT},()=>({color:new T.Color()}));
    }
    const yaw=this.heading-(!bike && i<2 ? this.vehicle.steer || 0 : 0);
    const rx=Math.cos(yaw), rz=-Math.sin(yaw);
    const along=dx*rz-dz*rx, across=dx*rx+dz*rz;
    const denom=Math.max(.00001,d,Math.abs(roll));
    const back=(.32*along+.68*roll)/denom;
    const shear=across/denom;
    // Some pieces cling to the rotating tread before peeling off. They
    // keep part of the wheel's translation and rise above the grass.
    const carry=along*roll>0 ? Math.sign(roll)*Math.min(16,Math.abs(p.treadSpeed)*Math.min(1,along/roll)) : 0;
    const lift=smooth(2,15,Math.abs(p.treadSpeed || 0));
    const push=Math.min(1.35,energy*(.76+.55*p.slip)*Math.sqrt(w.load)*(bike && i===1 ? 1.24 : 1));
    const forest=p.id===SURF.forest, meadow=p.id===SURF.meadow;
    const sx=p.sx ?? 0, sz=p.sz ?? 0;
    for (let j=0;j<n && this.n<LIMIT;j++) {
      const a=this.pool[this.n++];
      const leafy=this.random()<p.grass*(1-.65*p.mud);
      const turf=leafy && !forest;
      const litter=!leafy && forest && this.random()<.54*(1-p.mud);
      a.kind=leafy ? (this.random()<(turf ? .32 : .21)+.23*p.slip ? SOD : CUT) : litter ? CUT : CLOD;
      const clod=a.kind===CLOD, heavy=clod ? p.mud : 0;
      const side=bike ? (this.random()<.5 ? -1 : 1) : (i&1 ? 1 : -1);
      const peel=this.random()<(clod ? .27 : turf ? .67 : .48) ? lift : 0;
      const lateral=side*(.35+1.25*peel+this.random()*2.85)*push-shear*(1.3+2.6*push);
      const rear=back*(.42+(1.5+this.random()*4)*push)*(1-.28*heavy)-carry*peel*(turf ? .92 : .83);
      a.vx=rx*lateral-rz*rear;
      a.vz=rz*lateral+rx*rear;
      a.vy=Math.min(5.1,.65+(.9+this.random()*3.05)*push+peel*(1.35+push))*(1-.26*heavy);
      a.drag=a.kind===CUT ? 3.35 : clod ? 1.12-.72*heavy : 1.55;
      const t=(j+w.credit)/amount, offset=side*(bike ? .041 : .085)*this.random();
      a.first=t;
      a.x=p.x-dx*t+rx*offset; a.z=p.z-dz*t+rz*offset;
      a.floor=p.y-dy*t+offset*(rx*sx+rz*sz);
      a.y=a.floor+.045;
      a.slope=a.vx*sx+a.vz*sz;
      a.size=(.46+this.random()*.96)*(clod ? .43+.47*heavy+.17*p.slip : turf ? 1.24 : 1);
      a.width=litter ? 2.8 : .74+this.random()*.64;
      a.turn=(this.random()-.5)*43;
      a.phase=this.random()*6.28;
      a.age=0;
      a.life=.36+this.random()*.24+.18*push;
      const k=(.71+.58*this.random())*(1-.41*p.mud);
      if (clod) a.color.setRGB(.17*k,.091*k,.048*k);
      else if (litter) a.color.setRGB(.26*k,.116*k,.033*k);
      else if (meadow) a.color.setRGB(.32*k,.34*k,.065*k);
      else if (turf) a.color.setRGB(.14*k,.295*k,.039*k);
      else a.color.setRGB(.096*k,.218*k,.029*k);
    }
  }

  advance(dt) {
    // Anchor each batch near its particles before writing float matrices.
    const first=this.pool[0];
    for (const mesh of this.meshes) {
      mesh.position.set(first.x,first.y,first.z);
      mesh.count=0;
    }
    for (let i=0;i<this.n;) {
      const a=this.pool[i];
      const h=dt*a.first;
      a.first=1;
      a.age+=h;
      const drag=Math.exp(-a.drag*h), step=(1-drag)/a.drag;
      a.x+=a.vx*step; a.z+=a.vz*step;
      a.floor+=a.slope*step;
      a.y+=a.slope*step+(a.vy-4.905*h)*h;
      a.vx*=drag; a.vz*=drag; a.slope*=drag; a.vy-=9.81*h;
      if (a.age>=a.life || a.y<=a.floor) {
        this.pool[i]=this.pool[--this.n]; this.pool[this.n]=a;
        continue;
      }
      const mesh=this.meshes[a.kind], o=mesh.position;
      const size=a.size*(1-smooth(.62,1,a.age/a.life))*smooth(0,.044,a.y-a.floor);
      const turn=a.age*a.turn;
      pose.rotation.set(turn,a.phase+turn*.75,a.phase-turn*.52);
      pose.position.set(a.x-o.x,a.y-o.y,a.z-o.z);
      pose.scale.set(size*a.width,size,size);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count,pose.matrix);
      mesh.setColorAt(mesh.count++,a.color);
      i++;
    }
    for (const mesh of this.meshes) {
      mesh.visible=mesh.count>0;
      if (mesh.visible) mesh.instanceColor.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
    }
  }

  dispose() {
    if (this.meshes) for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
