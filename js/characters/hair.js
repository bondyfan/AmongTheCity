import * as THREE from 'three';
import { patchPeopleMaterial } from '../peoplemat.js';
import { cuts } from './appearance.js';

// Rocketbox keeps flyaways on separate alpha cards. The solid hairstyle
// (including buns and ponytails) is part of near_head on these models.
// Keep every face triangle, UV and skin weight, fitting the bulk behind
// the ears and above the hairline to the cranium before styling it.
function foundation(av, start) {
  const src = av.geometry, [first, count] = av.ranges.head;
  const g = new THREE.BufferGeometry(), p = src.attributes.position.clone();
  for (const [k, attr] of Object.entries(src.attributes)) g.setAttribute(k, k === 'position' ? p : attr);
  g.setIndex(src.index);
  g.setDrawRange(start, first + count - start);
  const pivot = av.rig.map.head * 3, rest = av.rig.worldP;
  const visited = new Set();
  for (let j = first; j < first + count; ++j) {
    const i = src.index.getX(j);
    if (visited.has(i)) continue;
    visited.add(i);
    const y = p.getY(i) - rest[pivot+1], z = p.getZ(i) - rest[pivot+2], x = p.getX(i);
    if (y < .148 && Math.abs(x) < .099 && (z < .074 || y < 0 && z < .10)) continue;
    const dy = Math.max(0, y - .112);
    const r = Math.max(1, Math.hypot(x/.09, dy/.103, (z+.012)/.107));
    p.setXYZ(i, x/r, rest[pivot+1] + (z > .1 ? Math.max(.043, y - dy) : y - dy) + dy/r,
      rest[pivot+2] - .012 + (z+.012)/r);
  }
  g.boundingBox = src.boundingBox;
  return g;
}

// Tapered, overlapping locks. All roots and tips share one skinned draw
// call and the exact head bone used by the face, even on a different body.
function strands(av, cut) {
  const pos = [], threads = [], colors = [], indices = [], bones = [], weights = [];
  const bone = av.rig.map.head, origin = new THREE.Vector3().fromArray(av.rig.worldP, bone*3);
  const tone = new THREE.Color(av.meta.hair ?? 0x39271f).lerp(new THREE.Color(0x44332b), .17);
  const hg = av.meta.hg;
  const count = hg ? 660 : 275;
  let seed = 907;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  function lock(start, control, end, width, shade, axis) {
    const curve = new THREE.QuadraticBezierCurve3(start, control, end);
    // Narrower tufts fit the HG temples. Keep the triangle budget close
    // to the old cut by using a triangular cross section.
    const sides = hg ? 3 : 6, steps = hg ? 8 : 7;
    if (hg) {
      width *= .27+.35*rand();
      end.x += (rand()-.5)*.009;
      end.z += (rand()-.5)*.011;
    }
    const streak = Array.from({length:sides}, () => .72 + rand()*.55);
    for (let i=0; i<=steps; ++i) {
      const t = i/steps, center = curve.getPoint(t).add(origin), tangent = curve.getTangent(t);
      const n = new THREE.Vector3().crossVectors(tangent, axis).normalize();
      const u = new THREE.Vector3().crossVectors(n, tangent);
      const radius = width * Math.pow(1-t, .58) * (.12 + 1.36*Math.sin(Math.PI*t)**.54);
      for (let j=0; j<sides; ++j) {
        const a = j*Math.PI*2/sides, k = pos.length/3;
        const v = center.clone().addScaledVector(u, radius*Math.cos(a)).addScaledVector(n, radius*.57*Math.sin(a));
        pos.push(v.x,v.y,v.z);
        threads.push(Math.cos(a),t);
        const lum = shade * streak[j] * (.48+.82*t);
        colors.push(tone.r*lum,tone.g*lum,tone.b*lum);
        weights.push(1,0,0,0); bones.push(bone,0,0,0);
        const b = j === sides-1 ? k+1-sides : k+1;
        if (i) indices.push(k-sides,b-sides,k, k,b-sides,b);
      }
    }
  }
  const X = new THREE.Vector3(1,0,0), Z = new THREE.Vector3(0,0,1);
  const v = (x,y,z) => new THREE.Vector3(x,y,z);
  for (let i=0; i<count; i++) {
    const x = rand()*2-1, r = Math.sqrt(1-x*x);
    const f = rand(), a = (f-.5)*2.65;
    const root = v(.078*x,.114+.09*r*Math.cos(a),-.012+.092*r*Math.sin(a));
    const shade = .8 + rand()*.8;
    if (cut === 'quiff') {
      // Short temples and a raised forelock combed back over the crown.
      const lift = (.046 + .068*(1-f))*r*r;
      const sweep = .042 + .082*r*(1-f);
      lock(root, v(.091*x,root.y+lift+.018,root.z-.031*(1-f)),
        v(.091*x+.012*r,root.y+.48*lift-.045*f,root.z+sweep),
        .007+rand()*.006,shade,X);
    } else if (cut === 'bob') {
      // Part at the crown. Fan around the cheeks and nape, then turn the
      // ends inward just below the jaw. Keep the centre of the face clear.
      const side = Math.sign(x) || 1, angle = -.91 + 2.48*f;
      const edge = .106*Math.cos(angle)*side, depth = .13*Math.sin(angle);
      // Start on the opposite side of the part so the two layers overlap.
      // The roots follow the rounded skull down to the hairline.
      root.set(-.012-.014*side+rand()*.009, .217-.051*Math.pow(2*f-1,2), -.097+.175*f);
      lock(root, v(1.52*edge,.217+rand()*.019-.026*Math.abs(2*f-1),1.31*depth),
        v(edge+.005*x,-.01+.024*f+rand()*.012,depth-.008),
        .007+rand()*.004,shade,Z);
    } else if (cut === 'wave') {
      const h = Math.cos(a*.88);
      root.z = -.023+.094*r*Math.sin(a);
      root.y = .12 + .083*r*h;
      lock(root, v(.065*x-.011,.144+.137*h+.022*r+rand()*.013,1.25*root.z-.019),
        v(.088+.018*x,.118+.038*h+.019*x,root.z+.046), .005+rand()*.006,shade,Z);
    } else if (cut === 'crest') {
      root.x *= .57;
      const peak = .064 + rand()*.04;
      lock(root, v(.035*x,root.y+peak*.69,root.z+.01),
        v(.012*x+rand()*.012-.006,.139+(.092+peak)*Math.cos(a)-.028*x*x, root.z+.035+.022*f),
        .006+rand()*.006,shade,X);
    } else {
      const fringe = Math.min(1, (1-f)*1.6);
      const tip = -.014 - r*.117*Math.sin(fringe*1.52);
      lock(root, v(.096*x,.14+.127*r*Math.cos(a*.75),root.z-.053),
        v(.09*x+.016*rand(),.12+r*(.092-.084*fringe**3)+rand()*.014,tip),
        .005+rand()*.007,shade,X);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('thread',new THREE.Float32BufferAttribute(threads,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  g.setIndex(indices);
  // HG's crown is about 18 cm above the joint, centred over it.
  if (hg) g.translate(-origin.x,-origin.y,.012-origin.z).scale(.94,.86,.96)
    .translate(origin.x,origin.y,origin.z);
  g.computeVertexNormals();
  return g;
}

let finish;
export function styleHair(av, wearer, cut, start = wearer.geometry.drawRange.start) {
  if (!Object.hasOwn(cuts, cut) || !(av.ranges?.head || av.meta.hg)) return null;
  const cache = av.partGeo ??= {};
  const base = av.meta.hg ? null : (cache['trim'+start] ??= foundation(av, start));
  const shape = cache[cut] ??= strands(av,cut);
  finish ??= patchPeopleMaterial(new THREE.MeshStandardMaterial({vertexColors:true, roughness:.65, envMapIntensity:.22}), 'hair-strands', sh => {
    sh.vertexShader = 'attribute vec2 thread; varying vec2 fiber;\n'+sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfiber=thread;');
    sh.fragmentShader = 'varying vec2 fiber;\n'+sh.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float x = 35. * fiber.x + 1.6 * sin(4. * fiber.y + fiber.x);
      float strength = 1. - smoothstep(.6, 3., fwidth(x));
      diffuseColor.rgb *= .78 + strength * (.28*sin(x) + .17*sin(2.73*x));
    `);
  });
  const hair = new THREE.SkinnedMesh(shape, finish);
  hair.name = cuts[cut];
  hair.userData.base = base;
  hair.bindMode = 'detached';
  hair.bind(wearer.skeleton, wearer.bindMatrix);
  hair.scale.copy(wearer.scale);
  hair.layers.mask = wearer.layers.mask;
  hair.boundingSphere = wearer.boundingSphere;
  hair.renderOrder = 2;
  hair.castShadow = true;
  return hair;
}
