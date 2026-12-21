import { BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, Sphere } from 'three';
import { rng } from '../../seeded.js';
import { CLAY, v } from './geometry.js';

// X and Y span one course, Z is the relief in metres. The channel runs
// downhill into the next tile. The bottom lip has its own dark cut face.
export function tileProfile(slate) {
  const pos = [], colors = [], indices = [], finish = [];
  const profile = slate ? [[0,0],[.09,.006],[.58,.009],[.98,.004],[1,0]]
    : [[0,.01],[.14,.033],[.26,.029],[.43,.004],[.74,0],[.98,.013],[1,.01]];
  const strip = (y,z,k) => {
    const start = pos.length/3;
    for (const [x,h] of profile) {
      pos.push(x,y,h+z);
      colors.push(k,k,k);
      finish.push(CLAY,-2,0);
    }
    if (start) for (let i=1;i<profile.length;i++) {
      const a = start-profile.length+i-1, b = start+i-1;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
  };
  strip(-.027,.007,.28);
  strip(-.027,.038,.87);
  strip(.036,.039,1.14);
  strip(.77,.019,.96);
  strip(1.025,.009,.46);
  const g = new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setAttribute('finish',new Float32BufferAttribute(finish,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function courses(slope, id, profile, material, paint, index) {
  const {a, u, up, n, cols, rows} = slope;
  const count = rows*cols;
  const mesh = new InstancedMesh(profile, material, count);
  mesh.name = 'tiles:'+id+':'+index;
  const rand = rng(id+index*131), m = new Matrix4(), color = new Color(), p = v();
  const bounds = new Sphere();
  let i = 0;
  const x = u.clone().divideScalar(cols), y = up.clone().divideScalar(rows);
  m.makeBasis(x,y,n);
  for (const q of [a, a.clone().add(u),a.clone().add(up),a.clone().add(u).add(up)])
    bounds.expandByPoint(q);
  for (let j=0; j<rows; j++) for (let k=0; k<cols; k++) {
    p.copy(a).addScaledVector(x,k).addScaledVector(y,j+(rand()-.5)*.032).addScaledVector(n,rand()*.006);
    mesh.setMatrixAt(i,m.setPosition(p));
    color.setHex(paint).multiplyScalar(.82+rand()*.37);
    color.r *= .94+.12*rand();
    if (rand()<.023) color.multiplyScalar(1.48);
    mesh.setColorAt(i++,color);
  }
  bounds.radius += .16;
  mesh.boundingSphere = bounds;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true; // the continuous roof below casts the shadow
  return mesh;
}
