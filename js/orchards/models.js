import * as T from 'three';
import { rnd } from '../treeshapes.js';
import { growthBounds } from '../webgpu/tree-ultra.js';

const TAU=Math.PI*2;
const tint=new T.Color();
const colours=[0xd82924,0xcac748,0xbf1021,0x68479c,0xff9632,0xff7553,0x90a342,0x81913c];
const radii=[.027,.031,.010,.018,.021,.029,.012,.014];

// Small indexed templates, each shared by an entire batch of trees.
class Form {
  p=[]; c=[]; uv=[]; idx=[];
  vertex(x,y,z,colour,light=1) {
    const k=this.p.length/3;
    this.p.push(x,y,z);
    tint.setHex(colour).multiplyScalar(light);
    this.c.push(Math.min(1,tint.r),Math.min(1,tint.g),Math.min(1,tint.b));
    this.uv.push(1,0);
    return k;
  }
  finish() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
  stem(a,b,r,colour=0x775129) {
    const axis=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize();
    const u=new T.Vector3(0,1,0);
    if(Math.abs(axis.y)>.94)u.set(1,0,0);
    u.cross(axis).normalize();
    const v=new T.Vector3().crossVectors(axis,u);
    for(let i=0;i<3;i++) {
      const c=r*Math.cos(TAU*i/3),s=r*Math.sin(TAU*i/3);
      const x=u.x*c+v.x*s,y=u.y*c+v.y*s,z=u.z*c+v.z*s;
      const k=this.vertex(a[0]+x,a[1]+y,a[2]+z,colour);
      this.vertex(b[0]+x*.62,b[1]+y*.62,b[2]+z*.62,colour);
      const j=k+(i===2?-4:2);
      this.idx.push(k,j,k+1,k+1,j,j+1);
    }
  }
  leaf([x,y,z],a,r,h) {
    const c=r*Math.cos(a),s=r*Math.sin(a);
    const k=this.vertex(x,y,z,0x39491b);
    this.vertex(x+.45*c-.24*s,y+h*.54,z+.45*s+.24*c,0x657328);
    this.vertex(x+.45*c+.24*s,y+h*.54,z+.45*s-.24*c,0x4c6a1a);
    this.vertex(x+.55*c,y+h*.54+.13*r,z+.55*s,0x849536);
    this.vertex(x+c,y+h,z+s,0x849b30);
    this.idx.push(k,k+1,k+3,k+3,k+1,k+4,k,k+3,k+2,k+2,k+3,k+4);
  }
  // Rounded petals with small notches and a raised centre.
  blossom(x,y,z,r,a,colour,tilt,centre=true) {
    const c=Math.cos(a),s=Math.sin(a),slope=Math.sin(tilt),up=Math.cos(tilt);
    const k=this.vertex(x,y,z,colour);
    for(let i=0;i<20;i++) {
      const rad=r*[.46,.92,1,.92][i%4];
      const u=Math.cos(.05*i*TAU+a)*rad,v=Math.sin(.05*i*TAU+a)*rad;
      const h=i%4?r*.32:r*.1;
      this.vertex(x+u*s+c*(v*slope+h*up),y+v*up-h*slope,z-u*c+s*(v*slope+h*up),colour);
      this.idx.push(k,k+1+i,k+1+(i+1)%20);
    }
    if(!centre)return;
    const mid=this.vertex(x+c*.26*r*up,y-.26*r*slope,z+s*.26*r*up,0xffcb43);
    for(let i=0;i<5;i++){
      const u=Math.cos(i*.2*TAU)*r*.27,v=Math.sin(i*.2*TAU)*r*.27;
      this.vertex(x+u*s+c*v*slope,y+v*up,z-u*c+s*v*slope,0xe89c2d);
      this.idx.push(mid,mid+1+i,mid+1+(i+1)%5);
    }
  }
  fruit(x,y,z,r,kind,random) {
    const pear=kind===1,cherry=kind===2;
    const ring=cherry?5:7;
    const h=r*(pear?1.68:kind===3?1.27:.96);
    const colour=kind===0 && random()<.13?0xe5a535:colours[kind];
    const k=this.vertex(x,y-h*.87,z,colour,.48);
    const phase=random()*TAU;
    const profile=pear?[[-.63,.8],[-.2,1],[.36,.62],[.84,.32]]:
      cherry?[[-.46,.85],[.45,1]]:[[-.64,.72],[-.08,.97],[.48,1],[.84,.62]];
    for(let m=0;m<profile.length;m++)for(let j=0;j<ring;j++) {
      const [dy,w]=profile[m],a=phase+j*TAU/ring;
      const sun=1+.22*Math.sin(a);
      const blush=kind===0 && j<2?0xf58a32:colour;
      const p=this.vertex(x+r*Math.cos(a)*w,y+dy*h,z+r*Math.sin(a)*w,blush,(.85+dy*.31)*sun);
      const q=j+1===ring?p+1-ring:p+1;
      if(!m)this.idx.push(k,p,q);
      else this.idx.push(p-ring,p,q,q,q-ring,p-ring);
    }
    const last=this.vertex(x,y+h*(pear?1:.67),z,colour,.67);
    for(let i=0;i<ring;i++)this.idx.push(last,last-ring+(i+1)%ring,last-ring+i);
    return [x,y+.76*h,z];
  }
}

// Pick outer vertices of the exact model and variant the player sees.
// The WebGPU tree pass supplies the same gusts, crown spread and lean.
export function bearingWood(base,kind,bloom,ultra) {
  const {position:p,uv,aGeoN:n}=base.attributes;
  const points=[],wood=[],shape=new Form();
  let step=0;
  const random=()=>rnd(731+kind*113,++step);
  for(let i=0;i<p.count;i++) {
    if(uv.getY(i)<.5) {
      if(p.getY(i)>-.95)wood.push([p.getX(i),p.getY(i),p.getZ(i)]);
      continue;
    }
    if(!bloom && p.getY(i)>.75)continue;
    const exposure=n.getX(i)*p.getX(i)+n.getY(i)*p.getY(i)+n.getZ(i)*p.getZ(i);
    if(exposure>(bloom ? .65 : .52))points.push(i);
  }
  const count=Math.min(points.length,bloom?(ultra?84:48):(ultra?50:30));
  for(let j=0;j<count;j++) {
    const i=points[Math.floor((j+random())*points.length/count)];
    const tip=f=>[p.getX(i)+f*n.getX(i),p.getY(i)+f*n.getY(i),p.getZ(i)+f*n.getZ(i)];
    const [x,y,z]=tip((bloom ? .048 : -.025)+random()*.048);
    const angle=Math.atan2(z,x);
    const joint=[x,y+.035,z];
    // Attach each spur to a real limb. Leaves thin out as the camera gets
    // close, so a connection just to the surface of the crown would float.
    let anchor,dist=Infinity;
    for(const q of wood) {
      const d=(q[0]-x)**2+(q[1]-joint[1])**2+(q[2]-z)**2;
      if(d<dist){dist=d;anchor=q}
    }
    if(!anchor)continue;
    const elbow=[x*.42+anchor[0]*.58,y*.42+anchor[1]*.58+.075,z*.42+anchor[2]*.58];
    shape.stem(anchor,elbow,.0078);
    shape.stem(elbow,joint,.0048);
    for(let f=0;f<3;f++)shape.leaf(joint,angle+f*2.4,.046+.035*random(),.054*random()-.027);
    if(bloom && kind>=6) {
      const end=[x+.018,y-.04,z];
      shape.stem(joint,end,.009,0xc0ad41);
      shape.stem(end,[x+.008,y-.073,z],.007,0xb7a535);
    } else if(bloom) {
      const pink=kind===5?0xff94af:kind===0?0xffc7d1:0xffe6dc;
      for(let f=0;f<5;f++) {
        const a=angle+f*2.4;
        const u=x+.042*Math.cos(a),v=y-.004+.019*f,w=z+.042*Math.sin(a);
        shape.stem(joint,[u,v,w],.0018,0x8b8b34);
        shape.blossom(u,v,w,.016+.008*random(),a,random()<.37?pink:0xfffdf7,random()*2-1,f<2);
      }
    } else {
      const r=radii[kind]*(.77+.43*random());
      for(let f=0;f<(kind===2?3:1);f++) {
        const u=x+f*r*Math.cos(f*2.3),v=y-r*(.53+random()*.48),w=z-f*r*Math.sin(f*2.3);
        shape.stem(joint,shape.fruit(u,v,w,r,kind,random),.0025,0x817038);
      }
    }
  }
  const geo=shape.finish();
  growthBounds(geo);
  return geo;
}

export function verge() {
  const bed=new Form();
  let step=0;
  const random=()=>rnd(4219,++step);
  for(let i=0;i<31;i++) {
    const a=2.4*i,r=.14+random()*.78,x=r*Math.cos(a),z=r*Math.sin(a);
    const height=.14+random()*.33*(1-r*.52);
    for(let b=0;b<8;b++) {
      const u=random()*TAU,c=Math.cos(u),s=Math.sin(u);
      const h=height*(.45+random()*.8),w=.009+random()*.012;
      const k=bed.vertex(x-s*w,-.14,z+c*w,0x334522);
      bed.vertex(x+s*w,-.14,z-c*w,0x334522);
      bed.vertex(x+.055*c-w*s,h*.58,z+.055*s+w*c,0x6f802e);
      bed.vertex(x+.055*c+w*s,h*.58,z+.055*s-w*c,0x859235);
      bed.vertex(x+.149*c,h,z+.149*s,0xb4bd5b);
      bed.idx.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
    }
    if(i%4===0) {
      bed.stem([x,-.06,z],[x+.03,height,z],.007,0x738b37);
      bed.blossom(x+.03,height,z,.028,a,i%8?0xfcf1cf:0xe9c630,-1.23);
    }
  }
  return bed.finish();
}
