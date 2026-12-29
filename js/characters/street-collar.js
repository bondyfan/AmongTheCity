import * as THREE from 'three';
import { SLOT } from './skeletonmap.js';
import { streetOutfit } from './hg-outfits.js';

// A neck opening, folded rim and dropped hood in one strip mesh. It inherits
// the detailed body's visibility and scale. The distant batches need no prop.
let cloth;
export function streetCollar(av, rows, skeleton) {
  if (rows?.[4] !== -2) return null;
  const top = streetOutfit(av.id)?.top;
  const hood = top === 'hoodie';
  if (!hood && top !== 'vest') return null;
  const {slotBone, worldP} = av.rig;
  const chest = slotBone[SLOT.chest], neck = slotBone[SLOT.neck];
  const y = worldP[3*neck+1], z = worldP[3*neck+2];
  const size = THREE.MathUtils.clamp(rows[2]/.177,.89,1.15);
  const pos = [], color = [], bones = [], weight = [], faces = [];
  // radius, height, drape on back, brightness, neck influence
  const profile = hood ? [
    [.074,-.028,.00,.44,.58],[.086,.027,.02,.57,.60],
    [.100,.036,.05,1.12,.51],[.114,.024,.22,.93,.46],
    [.126,.018,.43,.69,.38],[.135,.015,.66,1.07,.26],
    [.140,.005,.84,.83,.18],[.126,-.019,1,.62,.06],
    [.104,-.041,.96,.45,.04],[.074,-.060,.58,.34,.08],
  ] : [
    [.071,-.056,0,.54,.34],[.080,.017,0,.58,.53],
    [.089,.021,0,1.15,.52],[.095,.015,0,.89,.45],
    [.103,-.026,0,.82,.39],[.118,-.069,0,.62,.24],
  ];
  const sides = 28;
  for (const [j,[radius, height, drop, tone, w]] of profile.entries()) {
    for (let i=0; i<=sides; ++i) {
      const a = (i/sides-.5)*(hood ? 2*Math.PI : 5.94);
      const back = Math.cos(a), roll = Math.max(0, back);
      const front = Math.max(0,-back);
      const fold = Math.sin(6*a + drop*3) * .006 + Math.cos(a*3)*.005;
      const r = (radius+fold)*size;
      const dy = height + fold - .052*front*front - .205*drop*roll + .009*Math.sin(a)*front;
      const dz = back*(r+.036*roll+(hood ? .016 : .031)*front) + .063*Math.sin(drop*2.7)*roll;
      pos.push(r*Math.sin(a),y+dy*size,z+dz);
      const seam = hood && i===sides/2 ? .72 : 1;
      const light = tone*(.89+fold*13)*seam;
      color.push(rows[16]*light,rows[17]*light,rows[18]*light);
      bones.push(neck,chest,0,0);
      weight.push(w,1-w,0,0);
      const n = pos.length/3-1, prev = n-sides-1;
      if (i && j) faces.push(prev-1,prev,n, n,n-1,prev-1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color,3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones,4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight,4));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  cloth ??= new THREE.MeshStandardMaterial({roughness:.94, vertexColors:true, side:THREE.DoubleSide});
  const collar = new THREE.SkinnedMesh(geo,cloth);
  collar.name = hood ? 'Kapuce' : 'Límec vesty';
  collar.bindMode = 'detached';
  collar.bind(skeleton,new THREE.Matrix4());
  collar.castShadow = true;
  collar.renderOrder = 2;
  collar.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,y-.12,z),.51);
  return collar;
}
