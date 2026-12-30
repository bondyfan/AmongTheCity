import * as THREE from 'three';
import { SLOT } from './skeletonmap.js';
import { streetOutfit } from './hg-outfits.js';

// A neck opening, folded rim and dropped hood in one strip mesh. It inherits
// the detailed body's visibility and scale. The distant batches need no prop.
let cloth;
export function streetCollar(av, rows, skeleton, wrapped=false) {
  if (rows?.[4] !== -2) return null;
  const top = streetOutfit(av.id)?.top;
  const hood = !wrapped && top === 'hoodie';
  if (!wrapped && !hood && top !== 'vest') return null;
  const {slotBone, worldP} = av.rig;
  const chest = slotBone[SLOT.chest], neck = slotBone[SLOT.neck];
  const y = worldP[3*neck+1], z = worldP[3*neck+2];
  const size = THREE.MathUtils.clamp(rows[2]/.177,.89,1.15);
  const pos = [], color = [], bones = [], weight = [], faces = [];
  // radius, height, drape on back, brightness, neck influence
  const stand = wrapped && rows[6]===0;
  const profile = stand ? [
    [.056,-.026,0,.49,.5],[.063,.024,0,.66,.64],
    [.073,.026,0,1.14,.6],[.078,.020,0,.83,.55],
    [.086,-.015,0,.74,.44],[.107,-.048,0,.94,.32],
    [.113,-.066,0,.72,.24],[.084,-.077,0,.43,.21],
  ] : wrapped ? [
    [.065,-.028,0,.49,.5],[.070,.045,0,.63,.64],
    [.081,.046,0,1.14,.6],[.093,.038,0,.80,.52],
    [.094,.023,0,.66,.5],[.107,.018,0,1.10,.44],
    [.111,-.002,0,.84,.38],[.106,-.011,0,.60,.37],
    [.125,-.021,0,.91,.32],[.125,-.047,0,.71,.26],
    [.093,-.061,0,.42,.23],
  ] : hood ? [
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
      const a = (i/sides-.5)*(hood || wrapped ? 2*Math.PI : 5.94);
      const back = Math.cos(a), roll = Math.max(0, back);
      const front = Math.max(0,-back);
      const fold = Math.sin(6*a + drop*3) * .006 + Math.cos(a*3)*.005;
      const wrap=wrapped ? rows[6] : 0;
      const r = (radius+fold)*size*(1+.047*wrap)+(wrapped ? .010 : 0);
      const dy = height + fold - (stand ? .028 : .052+.011*wrap)*front*front - .205*drop*roll + (.009+.006*wrap)*Math.sin(a)*front;
      const foldOut=wrapped ? .016+.05*Math.min(1,j/6) : 0;
      const dz = back*(r+.036*roll+(hood ? .016 : .031+foldOut)*front) + .063*Math.sin(drop*2.7)*roll;
      pos.push(r*Math.sin(a),y+dy*size+(wrapped ? .016 : 0),z+dz);
      const seam = hood && i===sides/2 ? .72 : 1;
      const light = tone*(.89+fold*13)*seam;
      const dye=wrapped && wrap>0 ? (wrap===2 && (j===3 || j===7) ? 20 : 28) : 16;
      color.push(rows[dye]*light,rows[dye+1]*light,rows[dye+2]*light);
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
  collar.name = wrapped ? 'Zimní nákrčník' : hood ? 'Kapuce' : 'Límec vesty';
  collar.bindMode = 'detached';
  collar.bind(skeleton,new THREE.Matrix4());
  collar.castShadow = true;
  collar.renderOrder = 2;
  collar.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,y-.12,z),.51);
  return collar;
}
