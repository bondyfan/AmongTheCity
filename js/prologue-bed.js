import * as THREE from 'three';
import { mergeGeometries } from '../libs/BufferGeometryUtils.js';
import { makeCitizen } from './citizen.js';

// A sitting bear. All dimensions below are radii, in metres. Bake the nap,
// seams and embroidered details into one coloured mesh, down to the paws.
function bear() {
  const patches = [];
  let seed = 891;
  const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const caramel = 0xba7142, honey = 0xe9b77d, felt = 0x834328, thread = 0x43271e, ribbon = 0x247076;
  function paint(g, hex, pile) {
    const p = g.attributes.position, n = g.attributes.normal;
    const c = new THREE.Color(hex), colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const light = (pile ? .81 + .31 * noise() : 1) * (.93 + .14 * n.getY(i));
      c.toArray(colors, 3 * i);
      for (let j = 0; j < 3; j++) colors[i * 3 + j] *= light;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    patches.push(g);
  }
  function pad(hex, x, y, z, w, h, d, tilt = 0, pitch = 0) {
    const pile = w > .016;
    const g = new THREE.SphereGeometry(1, pile ? 32 : 14, pile ? 22 : 10);
    g.scale(w, h, d).rotateZ(tilt).rotateX(pitch).translate(x, y, z);
    paint(g, hex, pile);
  }
  function stitch(hex, radius, points) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    paint(new THREE.TubeGeometry(path, points.length * 3, radius, 6), hex, false);
  }
  pad(caramel, 0, .107, 0, .083, .098, .075);
  pad(honey, 0, .106, -.046, .061, .07, .034);
  pad(caramel, 0, .243, -.002, .113, .099, .094);
  for (const s of [-1, 1]) {
    pad(caramel, .084*s, .313, .007, .046, .046, .029);
    pad(felt, .087*s, .317, -.014, .029, .028, .009);
    pad(0xe59a73, .087*s, .317, -.019, .022, .021, .006);
    pad(caramel, .091*s, .119, -.027, .036, .067, .039, .4*s, .48);
    pad(honey, .106*s, .074, -.064, .025, .023, .017);
    pad(caramel, .069*s, .048, -.054, .05, .048, .075, -.21*s);
    pad(honey, .072*s, .049, -.115, .039, .038, .016, -.19*s, .28);
    pad(felt, .072*s, .044, -.129, .021, .017, .005);
    for (const j of [-1,0,1]) pad(felt, .072*s + .014*j, .067 - j*j*.004, -.127, .005, .006, .004);
    pad(0x291e19, .042*s, .26, -.089, .0105, .012, .008);
    pad(0xffefcf, .042*s-.003, .264, -.096, .0028, .0028, .0014);
    stitch(thread, .0018, [[.033*s,.279,-.084],[.041*s,.283,-.081],[.05*s,.282,-.077]]);
  }
  pad(honey, 0, .223, -.087, .055, .039, .034);
  pad(thread, 0, .235, -.119, .019, .012, .009);
  stitch(thread, .0017, [[0,.23,-.122],[0,.218,-.122],[0,.215,-.121]]);
  for (const s of [-1,1]) stitch(thread, .0017, [[0,.215,-.121],[.012*s,.21,-.119],[.025*s,.215,-.117]]);
  // Darts in the forehead and a bow tied a little to one side.
  for (let i = 0; i < 7; i++) {
    const a = .38 + i * .155;
    pad(felt, 0, .243+.099*Math.sin(a), -.002-.094*Math.cos(a), .0015, .004, .0015, 0, a);
  }
  pad(ribbon, 0, .171, 0, .081, .019, .072);
  for (const s of [-1,1]) pad(ribbon, -.017+.026*s, .166, -.079, .026, .019, .011, .28*s);
  pad(0x4c9996, -.017, .165, -.088, .014, .014, .012);
  const toy = new THREE.Mesh(mergeGeometries(patches), new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1 }));
  for (const g of patches) g.dispose();
  toy.name = 'Medvídek';
  return toy;
}

// The sheet curls over a narrow fold at her shoulders. Use one continuous
// surface so neither the edge nor its shadow can cross her chin.
function quilt() {
  const g = new THREE.PlaneGeometry(1, 1, 58, 76);
  const p = g.attributes.position, colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i=0; i<p.count; i++) {
    const x = -p.getX(i) * .89, v = .5 - p.getY(i);
    const z = .593 - 1.52*v + .014*Math.sin(13*x+v);
    const edge = Math.abs(x), tuck = THREE.MathUtils.smoothstep(edge,.31,.452);
    const body = 1 - THREE.MathUtils.smoothstep(Math.abs(x+.058),.11,.34);
    const top = .807 + body*(.117 + .014*Math.cos(7*z)) - .045*edge
      + .055*Math.exp(-32*(z+.42)**2 - 30*x*x)
      + .014*Math.exp(-900*(v-.022)**2);
    const ripple = .007*Math.sin(x*52+z*4)+.004*Math.sin(x*109-z*8);
    const h = top+ripple - .19*tuck - (.18 + .11*body)*THREE.MathUtils.smoothstep(v,.89,1);
    p.setXYZ(i,x,h,z);
    c.setHex(v < .081 ? 0xf6f2e6 : v < .096 ? 0x548f9e : 0x8ab4c7);
    c.multiplyScalar((.96+4*ripple)*(1-.18*tuck)).toArray(colors,i*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));
  g.computeVertexNormals();
  // PlaneGeometry's top row is the head of the bed.
  const cover = new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide}));
  cover.name = 'Přikrývka';
  return cover;
}

// cf01 has separate eyeballs and upper/lower lid loops but no blink clip.
// Fold the upper rims down onto the lower ones on this instance only.
// U/V describe the two mirrored eye islands in her 1792 x 1280 atlas.
function sleepingLids(girl) {
  if (girl.avatar?.id !== 'cf01') return;
  const mesh = girl.parts.cluster;
  const g = mesh.geometry = mesh.geometry.clone();
  const { position:p, uv } = g.attributes;
  for (let i=0; i<p.count; i++) {
    const u = uv.getX(i)*1792, v = uv.getY(i)*1280;
    if (u > 1176 && u < 1296 && v > 647 && v < 775) {
      // Recess the eyeball behind the closed lids.
      p.setZ(i,p.getZ(i)+.012);
      continue;
    }
    const dx = (Math.abs(u-1408)-54)/22;
    if (Math.abs(dx) >= 1 || v < 195 || v > 232) continue;
    const seam = 1.3208 + .003*dx*dx;
    const k = THREE.MathUtils.smoothstep(v,195,208) * (1-THREE.MathUtils.smoothstep(v,224,232))
      * (1-THREE.MathUtils.smoothstep(Math.abs(dx),.78,1));
    p.setY(i,THREE.MathUtils.lerp(p.getY(i),seam+(218-v)*.000031,k));
  }
  g.computeVertexNormals();
  return g;
}

export function bedside(group) {
  const girl = makeCitizen({ uid:'kolin-dcera', archetype:'f30', height:1.28,
    jacket:0xdfe6ea, pants:0xdfe6ea, hair:0x4a3324 }, {faceDetail:true});
  girl.setLod('near');
  girl.standPose();
  // The recorded standing idle can turn her face into the pillow.
  if (girl.human) girl.state.kind = 'proc';
  const eyelids = sleepingLids(girl);
  const j = girl.parts;
  j.head.rotation.set(-.32,.57,.035);
  j.armL.rotation.z = -.1;
  j.armR.rotation.z = .1;
  girl.group.name = 'Dcera';
  girl.group.scale.setScalar(1.28/girl.headTop);
  girl.group.rotation.x = Math.PI/2;
  girl.group.position.set(-.058,.774,-.405);
  const blanket = quilt(), toy = bear();
  toy.scale.setScalar(.87);
  toy.rotation.set(.12,.42,-.095,'YXZ');
  toy.position.set(.249,.817,.448);
  group.add(girl.group,blanket,toy);
  return {
    update(t) {
      const lift = .004 * Math.sin(t*1.65);
      j.chest.rotation.x = -.127 + lift;
      j.head.rotation.y = .57 + lift*1.5;
      blanket.position.y = lift;
      toy.position.y = .817 + lift;
      toy.rotation.x = .12 + lift*1.2;
    },
    dispose() {
      girl.group.removeFromParent();
      girl.dispose();
      eyelids?.dispose();
      for (const m of [blanket,toy]) {
        m.removeFromParent();
        m.geometry.dispose();
        m.material.dispose();
      }
    },
  };
}
