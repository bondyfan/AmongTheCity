import * as T from 'three';
import { ease } from '../brook.js';
import { model } from './models.js';
import { habitats } from './habitat.js';

// Three small batches, no material or draw per animal. Keep positions
// relative to the eye so even the insect's legs survive long map offsets.
export class AnimalBatch {
  constructor(scene,kind,quality) {
    this.kind=kind;
    this.form=model(kind);
    this.count=0;
    const g=new T.BufferGeometry(),{xyz,indices}=this.form;
    const spec=habitats[kind],capacity=Math.ceil(spec.count*quality)*Math.ceil(spec.max*quality),n=xyz.length/3;
    for (const [key,size] of [['position',3],['normal',3],['color',4]]) {
      const a=new T.BufferAttribute(new Float32Array(capacity*n*size),size);
      g.setAttribute(key,a.setUsage(T.DynamicDrawUsage));
    }
    const triangles=new Uint16Array(indices.length*capacity);
    for (let k=0;k<capacity;k++)
      for (let i=0;i<indices.length;i++) triangles[k*indices.length+i]=k*n+indices[i];
    g.setIndex(new T.BufferAttribute(triangles,1));
    g.boundingSphere=new T.Sphere(new T.Vector3(),spec.reach+2);
    const material=new T.MeshStandardMaterial({vertexColors:true,transparent:true,
      roughness:kind==='fish'?.42:.72,depthWrite:false,metalness:kind==='fish'?.08:0});
    const mesh=this.mesh=new T.Mesh(g,material);
    mesh.name='Marsh '+kind;
    mesh.receiveShadow=true;
    mesh.visible=false;
    // Let floating plants and spray cover the light coming from below.
    mesh.renderOrder=kind==='mosquito'?1:-2;
    scene.add(mesh);
  }

  add(p,eye,visibility,t,sun,cloud) {
    const {length:L,depth,stroke,effort,tone,sx,sz}=p;
    const x=p.x-eye.x,z=p.z-eye.z,h=eye.y-p.water;
    const wet=depth>0;
    const distance=Math.sqrt(x*x+z*z+h*h);
    const reach=habitats[this.kind].reach;
    let alpha=visibility*ease((reach-distance)/(.38*reach));
    if (wet) {
      // Grazing views see mostly reflected sky. Suspended sediment
      // attenuates the longer light path to larger, deeper fish.
      alpha*=ease((h/distance-.065)/.32)*Math.exp(-depth*4.6);
      if (h<.025) return;
    }
    if (alpha<.012) return;
    const {position,normal,color}=this.mesh.geometry.attributes;
    const {xyz,normals,colors,wings,shadow}=this.form;
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    const swim=this.kind==='fish',gain=.78+.36*tone;
    const ripple=.023*Math.sin(7*t+p.x*3.1+p.z*1.7);
    const caustic=(p.x%1)*Math.PI*14+(p.z%1)*Math.PI*8+3*t;
    const flap=Math.sin(stroke)*.81;
    const gap=p.bed-depth;
    const offset=gap/Math.sqrt(.777+sun.y*sun.y);
    const shade=(1-cloud*.83)*ease(sun.y*3)*(1-ease(gap/.21));
    let at=this.count++*xyz.length/3;
    for (let i=0,j=0;i<xyz.length;i+=3,j+=4,at++) {
      const u=xyz[i],v=xyz[i+1],w=xyz[i+2];
      let up=v,across=w,bend=0;
      const bed=i<shadow;
      if (wet && !bed) {
        const k=Math.max(0,.22-u);
        const a=stroke+u*(swim?6.2:8.7);
        const power=effort*(swim?.224:.392);
        across+=power*k*k*Math.sin(a);
        bend=power*k*(k*(swim?6.2:8.7)*Math.cos(a)-2*Math.sin(a));
      } else if (i>=wings*3) {
        up+=Math.abs(w)*flap;
        across*=1-.4*flap*flap;
      }
      let dx=x+L*(c*u-s*across),dz=z+L*(s*u+c*across),dy=-h-depth+L*up;
      const nx=normals[i]-normals[i+2]*bend,nz=normals[i+2],ny=normals[i+1];
      const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
      normal.setXYZ(at,(c*nx-s*nz)*inv,ny*inv,(s*nx+c*nz)*inv);
      let a=alpha;
      if (wet) {
        // Inland water is opaque. Trace each animated 3D vertex to its
        // exit point on the surface, retaining the bent body's normals
        // for the regular WebGPU lighting, shadows and depth test.
        // Snell's law, air to water n=1.333, local tangent plane.
        if (bed) {
          dx-=sun.x*offset;
          dz-=sun.z*offset;
          a*=shade;
        }
        const d=(bed?p.bed:depth-L*up)+sx*(dx-x)+sz*(dz-z);
        const shift=d/(Math.sqrt(.777*(dx*dx+dz*dz)+1.777*h*h)+d);
        dx-=dx*shift+d*ripple;
        dz-=dz*shift+d*.017*Math.sin(5.1*t+u*4+tone*6);
        dy=-h+sx*(dx-x)+sz*(dz-z)+.002;
        a*=.84+.13*up;
      }
      position.setXYZ(at,dx,dy,dz);
      const light=gain*(wet?.91+.08*Math.sin(caustic+44*(dx-x)+25*(dz-z)):1);
      color.setXYZW(at,colors[j]*light*(swim?.74+.43*tone:1),colors[j+1]*light,
        colors[j+2]*light*(swim?1.19-.5*tone:1),colors[j+3]*a);
    }
  }

  finish(eye) {
    const {mesh}=this;
    mesh.visible=!!this.count;
    mesh.geometry.setDrawRange(0,this.count*this.form.indices.length);
    if (!this.count) return;
    mesh.position.copy(eye);
    for (const a of Object.values(mesh.geometry.attributes)) a.needsUpdate=true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
