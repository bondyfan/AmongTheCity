import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute,
  Group, Mesh, Shape, TorusGeometry } from 'three';
import { Soup } from '../carbody.js';
import { roundBox } from '../cabinkit.js';
import { dashboardMaterial, finish } from '../dashboard-finish.js';

const steel = finish(0xdce1df, .27, .61), edge = finish(0x838991, .36, .51);
const black = finish(0x191b21, .66), grip = finish(0x363940, .53);
const red = finish(0xdd4823, .46), slot = finish(0x08090c, .82);

// Millimetres, +Z out of the lock towards the driver's wrist. Keep the
// stationary housing, rotating plug and loose key to three shared draws.
function part(name, draw) {
  const shape = new Soup(true);
  const put = (mat, geo, x, y, z) => shape.add(geo.translate(x,y,z),mat);
  const disc = (mat, r, depth, z) =>
    put(mat,new CylinderGeometry(r,r,depth,32).rotateX(Math.PI/2),0,0,z);
  const box = (mat, w, h, d, x, y, z, r=0) =>
    put(mat,r ? roundBox(w,h,d,r,5) : new BoxGeometry(w,h,d),x,y,z);
  draw(put,box,disc);
  const g = shape.build().scale(.001,.001,.001);
  g.setAttribute('uv',new Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
  g.name = name;
  return g;
}

function housing(put,box,disc) {
  put(black,new CylinderGeometry(32,41,153,32).rotateX(Math.PI/2),0,0,-94);
  disc(grip,32,18,-15);
  disc(black,30,6,-5);
  put(steel,new TorusGeometry(28,1.4,8,36),0,0,-2);
  disc(slot,19,3,-2);
  for (const a of [-1.34,-.72,-.20,.20,.72,1.34])
    put(Math.abs(a)<.3 ? red : steel,new BoxGeometry(2,5,1.4).translate(0,23,0).rotateZ(a),0,0,-1.7);
}

function plug(put,box,disc) {
  disc(edge,17,4,-2);
  put(steel,new TorusGeometry(15,1,6,36),0,0,-.4);
  box(slot,5.6,17,1,0,0,.4, .45);
  box(black,2,4,1,0,11,.4);
}

function blade(put,box) {
  // The key shoulder is at Z=0. The bitted edge and milled channel remain
  // exposed during alignment, then disappear down the axis of the barrel.
  const path = new Shape();
  path.moveTo(-44,-2);
  for (const [z,y] of [[-41,-5],[-6,-5],[-5,-7],[5,-7],[5,7],[-5,7],
    [-6,5],[-12,5],[-15,2],[-18,5],[-22,5],[-25,3],[-27,5],[-32,2],[-35,5],[-40,5],[-44,1]])
    path.lineTo(z,y);
  path.closePath();
  const cut = new ExtrudeGeometry(path,{depth:3.4,bevelEnabled:false});
  put(steel,cut.translate(0,0,-1.7).rotateY(-Math.PI/2),0,0,0);
  box(edge,3.55,1.8,34,0,-1.4,-22);
  box(edge,9,16,6,0,0,4,1.4);
  box(red,4,2,6,0,8,4,1);
  box(black,15,33,54,0,0,33,6);
  box(edge,11,34,52,0,0,33,5);
  box(grip,16,31,49,0,0,33,5);
  box(black,17,24,39,0,0,32,4);
  box(red,16.5,34.4,4,0,0,15,2);
  box(red,17.4,19,6,0,0,19,2);
  for (const z of [29,41]) {
    box(grip,17.5,19,10,0,0,z,2);
    box(steel,17.8,7,4,0,0,z,1);
  }
  put(steel,new TorusGeometry(10,1.35,7,24).rotateY(Math.PI/2),0,-5,64);
}

let shell, cylinder, key;
export function ignitionModel() {
  shell ??= part('Ignition housing',housing);
  cylinder ??= part('Ignition plug',plug);
  key ??= part('Ignition key',blade);
  const group = new Group();
  const meshes = [shell,cylinder,key].map(geometry => {
    const mesh = new Mesh(geometry,dashboardMaterial);
    mesh.name = geometry.name;
    group.add(mesh);
    return mesh;
  });
  return { group, housing:meshes[0], plug:meshes[1], key:meshes[2] };
}
