import * as THREE from 'three';

export const sides = [-1, 1];
export const rubber = 0x171f29, steel = 0x818e95, charcoal = 0x323d48;
const colors = new Map(), u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();

// A batch has no Object3D per component. Paint is stored in linear RGB,
// normals in signed bytes, and UVs only on the sheet of printed details.
export class Batch {
  p = []; normals = []; rgb = []; uv = []; index = [];
  face(color, a, b, c, d, rect) {
    u.set(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
    v.set(c[0]-a[0], c[1]-a[1], c[2]-a[2]);
    n.crossVectors(u, v).normalize().multiplyScalar(127).round();
    let ink = colors.get(color);
    if (!ink) { ink = new THREE.Color(color); colors.set(color, ink); }
    const i = this.p.length / 3;
    this.index.push(i,i+1,i+2);
    if (d) this.index.push(i,i+2,i+3);
    for (const pt of d ? [a,b,c,d] : [a,b,c]) {
      this.p.push(pt[0],pt[1],pt[2]);
      this.normals.push(n.x,n.y,n.z);
      this.rgb.push(ink.r,ink.g,ink.b);
    }
    if (rect) {
      const [x,y,X,Y] = rect;
      this.uv.push(x,y,X,y,X,Y,x,Y);
    }
  }
  box(x,y,z,w,h,d,color,angle = 0) {
    const a = w/2, b = h/2, r = d/2, cs = Math.cos(angle), sn = Math.sin(angle);
    const pt = (i,j,k) => [x + i*cs - j*sn, y + j*cs + i*sn, z + k];
    const A = pt(-a,-b,-r), B = pt(a,-b,-r), C = pt(a,b,-r), D = pt(-a,b,-r);
    const E = pt(-a,-b,r), F = pt(a,-b,r), G = pt(a,b,r), H = pt(-a,b,r);
    this.face(color,D,C,B,A); this.face(color,E,F,G,H);
    this.face(color,A,B,F,E); this.face(color,H,G,C,D);
    this.face(color,E,H,D,A); this.face(color,B,C,G,F);
  }
  rod(a,b,size,color) {
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
    const f = size / (2 * Math.hypot(dx,dy,dz));
    const s = size / 2 / (Math.hypot(dx,dz) || 1);
    const x = dx || dz ? -dz*s : size/2, z = dx*s;
    const point = (p,i,j) => [p[0]+x*i+z*dy*f*j*2/size,p[1]-Math.hypot(dx,dz)*f*j,p[2]+z*i-x*dy*f*j*2/size];
    const A = point(a,1,1), B = point(a,-1,1), C = point(a,-1,-1), D = point(a,1,-1);
    const E = point(b,1,1), F = point(b,-1,1), G = point(b,-1,-1), H = point(b,1,-1);
    this.face(color,A,B,F,E); this.face(color,B,C,G,F);
    this.face(color,C,D,H,G); this.face(color,D,A,E,H);
  }
  // An ellipse on the end wall (axis x) or flank (axis z).
  disc(x,y,z,w,h,color,axis = 'z',steps = 12) {
    const at = i => {
      const a = 2*Math.PI*i/steps, dx = Math.cos(a)*w/2, Y = y+Math.sin(a)*h/2;
      return axis === 'z' ? [x+dx,Y,z] : [x,Y,z+dx];
    };
    for (let i=0; i<steps; i++) this.face(color,[x,y,z],at(i),at(i+1));
  }
  // Sweep a closed cross section between stations or around an opening.
  strip(color, a, b, closed = false) {
    for (let i=closed ? 0 : 1; i<a.length; i++) {
      const j = (i+a.length-1)%a.length;
      this.face(color,a[j],a[i],b[i],b[j]);
    }
  }
  finish() {
    if (!this.p.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p,3));
    geo.setAttribute('normal', new THREE.Int8BufferAttribute(this.normals,3,true));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb,3));
    if (this.uv.length) geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.index);
    geo.computeBoundingSphere();
    return geo;
  }
}
