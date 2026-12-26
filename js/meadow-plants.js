import * as T from '../libs/three.module.js';

// Geometry is shared by a whole species. Heights are relative to the
// parent tuft, lateral dimensions are scaled by its 65–90 cm spread.
const TAU=2*Math.PI;
export function plantGeometry(species) {
  const pos=[], up=[], rgb=[], normal=[], index=[];
  const pigment=new T.Color();
  function point(x,y,z,color,nx=0,nz=0) {
    const n=up.length;
    pos.push(x,y,z);
    up.push(Math.max(0,y));
    const k=1/Math.hypot(nx,1,nz);
    normal.push(nx*k,k,nz*k);
    pigment.setHex(color);
    rgb.push(pigment.r,pigment.g,pigment.b);
    return n;
  }
  function strip(a,b) { index.push(a,a+1,b,b,a+1,b+1); }
  function stem(x,z,h,dx,dz,width,base,tip) {
    // Two perpendicular slivers with the same seam at the flower head.
    for(let i=0;i<2;i++) {
      const w=i ? 0 : width, d=i ? width : 0;
      const a=point(x-w,-.05,z-d,base);
      point(x+w,-.05,z+d,base);
      point(x+dx-w*.62,h,z+dz-d*.62,tip);
      point(x+dx+w*.62,h,z+dz+d*.62,tip);
      strip(a,a+2);
    }
  }
  function leaf(x,y,z,a,length,rise,width,droop,base,light) {
    const c=Math.cos(a), s=Math.sin(a);
    const j=point(x,y,z,base);
    point(x+c*length*.46+s*width,y+rise*.64,z+s*length*.46-c*width,light,c*.6,s*.6);
    point(x+c*length*.46-s*width,y+rise*.64,z+s*length*.46+c*width,base,-c*.3,-s*.3);
    point(x+c*length,y+rise-droop,z+s*length,light,c,s);
    index.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  function flower(x,y,z,count,r,white) {
    const yellow=white ? 0xf6aa12 : 0xc47606;
    const heart=point(x,y+.011,z,yellow);
    const start=up.length;
    for(let i=0;i<count;i++) {
      const a=TAU*i/count,c=Math.cos(a),s=Math.sin(a);
      point(x+c*r*.32,y,z+s*r*.32,0xf6b317,c,s);
    }
    for(let i=0;i<count;i++) {
      const a=TAU*(i+.48)/count,c=Math.cos(a),s=Math.sin(a);
      const width=r*(white ? .19 : .43);
      const h=y+.007+.012*Math.sin(2*a)+(white ? -.005 : .012);
      const base=white ? 0xfffce4 : 0xffbd03;
      const tip=white ? 0xe9efff : 0xffe128;
      const m=start+i,n=start+(i+1)%count;
      const j=point(x+r*c+s*width,h,z+r*s-c*width,base,c*.4,s*.4);
      point(x+r*c-s*width,h,z+r*s+c*width,tip,c*.6,s*.6);
      point(x+r*1.14*c,h-.004,z+r*1.14*s,tip,c,s);
      index.push(heart,m,n,m,j,n,n,j,j+1,j,j+1,j+2);
    }
  }
  if (species===1) {
    // A nodding oat panicle beside a straighter, spent seed stalk.
    for(let i=0;i<2;i++) {
      const h=i ? 1.02 : 1.22;
      const dx=i ? .086 : -.078, dz=i ? -.042 : .055;
      stem(0,0,h,dx,dz,.0028,0x495425,i ? 0xc4a062 : 0x9b9d52);
      for(let j=0;j<10;j++) {
        const a=j*2.4+i, t=.79+.021*j, spread=i ? .009 : .036*(1-j*.081);
        const x=dx*t,z=dz*t, y=h*t;
        const c=Math.cos(a),s=Math.sin(a);
        leaf(x,y,z,a,spread,.063,i ? .0052 : .003,.012,0x989143,i ? 0xdcc78d : 0xb9b96a);
        if(!i && j<7) leaf(x+c*spread,y+.051,z+s*spread,a,.011,.036,.005,.006,0xc0ad64,0xded093);
      }
    }
    for(let i=0;i<7;i++) {
      const dry=i===3 || i===5;
      leaf(0,.01,0,i*2.4,.09+.025*(i%4),.48+.071*i,.006+.001*(i%3),.06+.05*(i%4),
        dry ? 0x84622f : 0x40531c,dry ? 0xd5b068 : 0x94a239);
    }
  } else {
    const h=species===4 ? .92 : 1.08;
    stem(0,0,h,.04,.027,.0038,0x34491b,0x8c9737);
    for(let j=0;j<7;j++) {
      const y=.12+j*.101;
      leaf(.04*y/h,y,.027*y/h,j*2.4,.13-.011*j,.16,.027-.002*j,.04,0x37551e,0x739133);
    }
    if(species===2) flower(.04,h,.027,12,.031,true);
    if(species===3) {
      flower(.04,h,.027,5,.018,false);
      stem(0,0,.91,-.037,.048,.0026,0x485a25,0x929737);
      flower(-.037,.91,.048,5,.017,false);
    }
    if(species===4) {
      // Paired whorls of meadow sage, violet in the open, dark near the calyx.
      for(let j=0;j<9;j++) for(let i=0;i<3;i++) {
        const t=.79+.026*j;
        leaf(.04*t,h*t,.027*t,i*TAU/3+.9*j,.026-.0016*j,.039,.008,.007,0x503268,0xa884d6);
      }
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,arr,size] of [['position',pos,3],['color',rgb,3],['up01',up,1],['normal',normal,3]])
    geo.setAttribute(name,new T.Float32BufferAttribute(arr,size));
  geo.setIndex(index);
  return geo;
}

// Share the accepted roots, floor heights and rolling cache of the turf.
// Only half of its cells are eligible. Two bins keep the reserve out of
// the ordinary draw. Publishing never scans the full disc a second time.
const RADIUS=29, NEAR=20, END=15;
export class MeadowPlants {
  constructor(scene,layer,material) {
    this.scene=scene;
    this.previous=new Uint8Array(layer.next.length);
    this.next=new Uint8Array(layer.next.length);
    // Expand by a cell diagonal on each side for jitter along the rim.
    const cap=Math.ceil(.5*Math.PI*(RADIUS/layer.spacing+3)**2);
    this.groups=[1,2,3,4].map(species=>{
      const mat=material(8,END,species===1 ? 2 : 3);
      const mesh=new T.InstancedMesh(plantGeometry(species),mat,cap);
      mesh.name=['','Meadow grasses','Oxeye daisy','Buttercup','Meadow sage'][species];
      mesh.frustumCulled=false;
      mesh.receiveShadow=true;
      mesh.count=0;
      scene.add(mesh);
      return {mesh,mat,cap,slots:new Uint32Array(cap),inner:0,full:0};
    });
  }
  begin() {
    this.next.fill(0);
    for(const g of this.groups) g.head=g.tail=0;
  }
  add(species,cell,slot,d2) {
    if (!species) return;
    this.next[cell]=species;
    if(d2>RADIUS*RADIUS) return;
    const g=this.groups[species-1];
    g.slots[d2<NEAR*NEAR ? g.head++ : g.cap-1-g.tail++]=slot;
  }
  publish(P) {
    const swap=this.previous;
    this.previous=this.next;
    this.next=swap;
    this.cx=P.cx; this.cz=P.cz;
    for(const g of this.groups) {
      const attr=g.mesh.instanceMatrix;
      g.inner=g.head;
      g.full=g.head+g.tail;
      g.mesh.count=g.full;
      if (!g.full) continue;
      // The parent turf still owns the scratch matrices at this point.
      // Store just slot indices while filling, avoiding four duplicate pools.
      for(let i=0;i<g.full;i++) {
        const src=16*g.slots[i<g.head ? i : i+g.cap-g.full];
        for(let j=0;j<16;j++) attr.array[i*16+j]=P.mats[src+j];
      }
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,16*g.full);
      attr.needsUpdate=true;
    }
  }
  update(x,z,time,visible) {
    const close=(x-this.cx)**2+(z-this.cz)**2<(NEAR-END)**2;
    for(const g of this.groups) {
      g.mesh.visible=visible;
      g.mesh.count=close ? g.inner : g.full;
      const shader=g.mat.userData.shader;
      if(shader) shader.uniforms.uTime.value=time;
    }
  }
  dispose() {
    for(const {mesh,mat} of this.groups) {
      this.scene.remove(mesh);
      mesh.dispose();
      mesh.geometry.dispose();
      mat.dispose();
    }
  }
}
