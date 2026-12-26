import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { BodyMesh } from '../../../bodymesh.js';

// Origin at the drinker's palm. The other hand closes 13 cm higher.
export const NECK = .13, LIP = .196;
export const CUP_RIM = .062, CUP_RADIUS = .041;

// One soft contact pass, even with no directional shadows.
export function contacts(feet) {
  const positions = [], colors = [], indices = [];
  for (const {x,y,z} of feet) {
    const base = positions.length/3;
    positions.push(x,y+.008,z);
    colors.push(0,0,0,.68);
    for (let i=0; i<20; i++) {
      const a = i*Math.PI/10;
      positions.push(x+.28*Math.sin(a),y+.008,z+.155*Math.cos(a));
      colors.push(0,0,0,0);
      indices.push(base,base+i+1,base+(i+1)%20+1);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position',new Float32BufferAttribute(positions,3));
  shape.setAttribute('color',new Float32BufferAttribute(colors,4));
  shape.setIndex(indices);
  const mesh = new Mesh(shape,new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
  const {position,color} = shape.attributes;
  // Only the second actor's front shoe moves.
  function follow(step,dy) {
    for (let i=42; i<63; i++) {
      const j = i*3;
      position.setXYZ(i,positions[j]+.315*step,positions[j+1]+dy*step,positions[j+2]+.058*step);
    }
    color.setW(42,.68-.46*Math.sin(step*Math.PI));
    position.needsUpdate = color.needsUpdate = true;
  }
  return {mesh,follow};
}

function vessel(name, profile, roughness) {
  const shape = new BodyMesh();
  const paper = name==='street-cup';
  shape.tube(profile.map(([y,rx,c,c2])=>({ y,rx,c,c2,
    rf:paper ? j=>1+.03*Math.sin(j*1.6+y*85)-.12*Math.exp(-((j-23+y*20)**2)/3) : undefined,
  })), { segs:paper ? 54 : 32, far:false });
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
