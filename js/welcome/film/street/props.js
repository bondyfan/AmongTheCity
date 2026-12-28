import {
  BufferGeometry, Float32BufferAttribute, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, Sphere, Vector3,
} from 'three';
import { BodyMesh } from '../../../bodymesh.js';

// Origin at the drinker's palm. The other hand closes 13 cm higher.
export const NECK = .13, LIP = .196;
export const CUP_RIM = .062, CUP_RADIUS = .041;

// Contact ellipses follow the same ankle targets as the leg solver.
export function contacts(feet,addDrops) {
  const positions = [], colors = [], indices = [];
  const segments = 20;
  const soles = feet.map(foot=>{
    const base = positions.length/3, ring = [];
    positions.push(0,0,0);
    colors.push(0,0,0,.68);
    for (let i=0;i<segments;i++) {
      const a = i*2*Math.PI/segments;
      const along = .254*Math.sin(a), width = .135*Math.cos(a);
      ring.push([.936*along-.351*foot.side*width,.351*foot.side*along+.936*width]);
      positions.push(0,0,0);
      colors.push(0,0,0,0);
      indices.push(base,base+i+1,base+(i+1)%segments+1);
    }
    return {base,foot,ring};
  });
  const splash = addDrops(positions,colors,indices);
  const shape = new BufferGeometry();
  shape.setAttribute('position',new Float32BufferAttribute(positions,3));
  shape.setAttribute('color',new Float32BufferAttribute(colors,4));
  shape.setIndex(indices);
  shape.boundingSphere = new Sphere(new Vector3(0,.52,0),1.48);
  const mesh = new Mesh(shape,new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
  mesh.name = 'street-contact';
  const {position,color} = shape.attributes;
  let previous;
  function follow(t) {
    // All contacts are stationary outside the step and splash.
    const time = Math.max(2.12,Math.min(3,t));
    if (time===previous) return;
    previous = time;
    for (const {base,foot,ring} of soles) {
      const {x,y,z,lift} = foot;
      const spread = 1+.17*lift;
      position.setXYZ(base,x,y+.008,z);
      color.setW(base,.68-.46*lift);
      for (let j=0;j<segments;j++) {
        const [u,v] = ring[j];
        position.setXYZ(base+j+1,x+u*spread,y+.008,z+v*spread);
      }
    }
    splash(time,position,color);
    position.needsUpdate = color.needsUpdate = true;
  }
  return {mesh,follow};
}

const sides = 54;
const crease = (j,y) => 1+.03*Math.sin(j*1.6+y*85)-.12*Math.exp(-((j-23+y*20)**2)/3);

function vessel(name, profile, roughness) {
  const shape = new BodyMesh();
  const paper = name==='street-cup';
  shape.tube(profile.map(([y,rx,c,c2])=>({ y,rx,c,c2,
    rf:paper ? j=>crease(j,y) : undefined,
  })), { segs:paper ? sides : 32, far:false });
  const mesh = new Mesh(shape.build(), new MeshStandardMaterial({
    vertexColors:true, roughness, envMapIntensity:.5,
  }));
  mesh.name = name;
  return mesh;
}

export function bottle() {
  const glass = 0x573012, light = 0x8e571c, dark = 0x311e12;
  const paper = 0xe9c691, band = 0xa64228;
  return vessel('street-bottle', [
    [-.12,0,dark],[-.12,.032,dark],[-.116,.037,glass],[-.1,.037,light,band],
    [-.094,.037,band,paper],[-.076,.037,paper,band],[-.068,.037,band,paper],
    [-.022,.037,paper,glass],[.044,.037,glass],[.061,.035,light],
    [.084,.023,glass],[.099,.019,dark],[.148,.016,light,paper],
    [.16,.015,paper,band],[.165,.015,band,glass],[.18,.014,glass],
    [.183,.017,light],[.194,.017,glass],[LIP,.014,light],
    [LIP,.011,light,dark],[.164,.011,dark],[.164,0,dark],
  ], .23);
}

export function cup() {
  const paper = 0xe7d9bb, sleeve = 0x875738, line = 0xbb845a;
  return vessel('street-cup', [
    [-.05,0,paper],[-.05,.029,paper],[-.043,.03,paper,sleeve],[-.038,.031,line,sleeve],
    [.022,.037,sleeve,line],[.028,.038,line,paper],[.055,.04,paper],
    [.058,.043,paper],[CUP_RIM,.042,paper],[CUP_RIM,.039,paper],
    [.046,.037,0xcebb9b],[-.023,.03,0x80654d,0x3c2417],[-.023,0,0x3c2417],
  ], .84);
}

// The last two tube rings are the coffee disc, split from the paper by
// the colour seam. Keep its free surface level in the world and let a
// short wave overtake the rim as the wrist snaps back.
export function coffeeSurface(paper) {
  const { position,normal } = paper.geometry.attributes;
  const edge = position.count-2*sides;
  const inverse = new Quaternion(), up = new Vector3();
  const circle = Array.from({length:sides},(_,j)=>{
    const theta = 2*Math.PI*j/sides;
    return [Math.sin(theta),-Math.cos(theta),.03*crease(j,-.023),
      .037*crease(j,.046),.039*crease(j,CUP_RIM)];
  });
  let prevX, prevZ, level;
  return t => {
    const age = Math.max(0,t-2.11);
    const wave = age<.9 ? .32*Math.sin(21*age)*Math.exp(-5.4*age) : 0;
    const h = .042-.011*MathUtils.smoothstep(t,2.155,2.29);
    up.set(0,1,0).applyQuaternion(inverse.copy(paper.quaternion).invert());
    const dx = -up.x/up.y, dz = -up.z/up.y+wave;
    if (level===h && prevX===dx && prevZ===dz) return;
    level = h;
    prevX = dx;
    prevZ = dz;
    const slope = Math.max(1,Math.hypot(dx,dz)/.92);
    up.set(-dx,slope,-dz).normalize();
    for (let j=0;j<sides;j++) {
      const [x,z,base,wall,rim] = circle[j];
      const y = Math.min(CUP_RIM-.0005,h+.037*(x*dx+z*dz)/slope);
      // Intersect the creased, tapered inside wall at this height.
      const r = .00045+(y>.046 ? MathUtils.lerp(wall,rim,(y-.046)/(CUP_RIM-.046))
        : MathUtils.lerp(base,wall,(y+.023)/.069));
      position.setXYZ(edge+j,x*r,y,z*r);
      position.setXYZ(edge+sides+j,0,h,0);
      normal.setXYZ(edge+j,up.x,up.y,up.z);
      normal.setXYZ(edge+sides+j,up.x,up.y,up.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}
