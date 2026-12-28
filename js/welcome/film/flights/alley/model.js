import {
  BufferGeometry, DataTexture, DoubleSide, Euler, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, Vector3,
} from 'three';
import { Batch } from '../../../../railfleet/geometry.js';

export const sides = [-1, 1];

// One tile of aggregate and rain trails. The same specks stay attached to
// each piece under camera motion, including when the flight is scrubbed.
function weathering(size) {
  const pixels = new Uint8Array(size*size*4);
  let seed = 238;
  const noise = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  for (let x=0; x<size; x++) {
    const streak = 20 * noise() ** 6;
    for (let y=0; y<size; y++) {
      const grit = noise();
      const grey = 251 - 23*noise() - 69*grit**8 - streak*(.5+.5*Math.sin(6*Math.PI*y/size+x));
      const i = 4*(x+y*size);
      pixels[i] = pixels[i+1] = pixels[i+2] = grey;
      pixels[i+3] = 255;
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// +Z is the front of a bin. Bake each local frame into the existing
// indexed prop batch so the whole bay draws once per surface finish.
class Surface extends Batch {
  corners = [[],[],[],[]];
  constructor(frame) {
    super();
    this.frame = frame;
  }
  face(color,a,b,c,d) {
    const { matrix, point } = this.frame;
    const [A,B,C,D]=this.corners;
    point.fromArray(a).applyMatrix4(matrix).toArray(A);
    point.fromArray(b).applyMatrix4(matrix).toArray(B);
    point.fromArray(c).applyMatrix4(matrix).toArray(C);
    if (d) point.fromArray(d).applyMatrix4(matrix).toArray(D);
    super.face(color,A,B,C,d && D);
  }
  // Sections from bottom to top, then back down into the bin. Width
  // and depth are full dimensions. A circular section is a turned part.
  form(profile, steps = 3) {
    let previous;
    for (const [y,w,d,r,paint] of profile) {
      const ring = [];
      for (let q=0; q<4; q++) {
        const x = (q===0 || q===3 ? 1 : -1)*(w/2-r);
        const z = (q<2 ? -1 : 1)*(d/2-r);
        const end = w===2*r && d===2*r ? steps-1 : steps;
        for (let i=0; i<=end; i++) {
          const a = (q+i/steps)*Math.PI/2;
          ring.push([x+r*Math.cos(a),y,z-r*Math.sin(a)]);
        }
      }
      if (previous) this.strip(paint,previous,ring,true);
      else for (let i=0; i<ring.length; i++) {
        this.face(paint,[0,y,0],ring[(i+1)%ring.length],ring[i]);
      }
      previous = ring;
    }
    // The last cap can be the floor inside an open container.
    const [y] = profile.at(-1);
    for (let i=0; i<previous.length; i++) {
      this.face(profile.at(-1)[4],[0,y,0],previous[i],previous[(i+1)%previous.length]);
    }
  }
  turn(profile,steps=4) {
    this.form(profile.map(([y,r,c])=>[y,2*r,2*r,r,c]),steps);
  }
  finish() {
    // Project in metres along the major axis of each face. Avoid
    // stretching the grain over side returns or up the wheel forks.
    for (let i=0; i<this.p.length; i+=3) {
      const x=Math.abs(this.normals[i]), y=Math.abs(this.normals[i+1]), z=Math.abs(this.normals[i+2]);
      const horizontal=y>Math.max(x,z);
      this.uv.push(this.p[i+(!horizontal && x>z ? 2 : 0)]*1.9,
        this.p[i+(horizontal ? 2 : 1)]*1.9);
    }
    return super.finish();
  }
}

export function contacts(mobile,frame) {
  const position=[], color=[], index=[];
  // All soft contacts on the slab share one transparent pass, independent
  // of the current direction and resolution of the world's sun shadows.
  function shadow(x,z,rx,rz,opacity) {
    const first=position.length/3, n=mobile ? 10 : 16;
    function vertex(dx,dz,a) {
      if (frame) frame.point.set(x+dx,.004,z+dz).applyMatrix4(frame.matrix).toArray(position,position.length);
      else position.push(x+dx,0,z+dz);
      color.push(.008,.011,.016,a);
    }
    vertex(0,0,opacity);
    for (let i=0; i<n; i++) {
      const a=2*Math.PI*i/n;
      vertex(rx*Math.cos(a),-rz*Math.sin(a),0);
      index.push(first,first+1+i,first+1+(i+1)%n);
    }
  }
  function mesh() {
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(position,3));
    geo.setAttribute('color',new Float32BufferAttribute(color,4));
    geo.setIndex(index);
    const shape=new Mesh(geo,new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
    shape.name='Bay contact shadows';
    return shape;
  }
  return {shadow,mesh};
}

export function assembly(mobile) {
  const frame = { matrix:new Matrix4(), point:new Vector3() };
  const matte = new Surface(frame), plastic = new Surface(frame), metal = new Surface(frame);
  const shade=contacts(mobile,frame);
  function at(x,y,z,yaw,build,pitch=0,roll=0) {
    const parent=frame.matrix;
    const local=new Matrix4().makeRotationFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
    frame.matrix=new Matrix4().multiplyMatrices(parent,local.setPosition(x,y,z));
    build();
    frame.matrix=parent;
  }
  function finish(parent) {
    const map=weathering(mobile ? 64 : 128);
    for (const [parts,name,roughness,metalness] of [
      [plastic,'Moulded tubs and lids',.44,.02],
      [metal,'Galvanised steel and casters',.36,.63],
      [matte,'Kerb, rubber and litter',.91,0],
    ]) {
      const material=new MeshStandardMaterial({map,vertexColors:true,roughness,metalness,side:DoubleSide});
      const mesh=new Mesh(parts.finish(),material);
      mesh.name=name;
      mesh.castShadow=mesh.receiveShadow=true;
      parent.add(mesh);
    }
    parent.add(shade.mesh());
    return map;
  }
  return {at,matte,plastic,metal,shadow:shade.shadow,mobile,finish};
}
