import * as THREE from 'three';
import { BONE } from '../bodyshape.js';
import { SLOT } from '../characters/skeletonmap.js';
import { parts } from '../police-gear-parts.js';
import { blue, navy, black, white, cyan } from './parts.js';

const helmets = new WeakMap(), shapes = new Map();
let paint;

// The visible head can be on a different skeleton from the pose driver.
// Bind one rigid shell to its drawn joint and inherit first-person hiding.
function shell(c) {
  const rig = c.avatar?.rig;
  const joint = rig ? rig.slotBone[SLOT.head] : BONE.head;
  const k = rig ? rig.dims.shoulderY / 1.44 : (c.arch?.h ?? 1.78) / 1.78;
  const y = rig ? rig.dims.headY + .104*k : 1.666*k;
  const z = rig ? rig.worldP[joint*3+2] - .028*k : -.007*k;
  const key = [joint,k,y,z].join('/');
  if (shapes.has(key)) return shapes.get(key);
  const a = parts();
  a.attach(joint);
  const oval = (color,w,h,d,up,back) => a.oval(color,w*k,h*k,d*k,0,y+up*k,z+back*k);
  oval(black,.124,.147,.147,.001,0);
  oval(blue,.138,.152,.162,.026,.008);
  oval(white,.14,.12,.166,.057,.006);
  oval(blue,.137,.106,.161,.076,.008);
  oval(navy,.142,.042,.17,.003,.006);
  oval(black,.117,.068,.063,.003,-.122);
  oval(0xbb5315,.108,.053,.045,.004,-.148);
  oval(0xffad31,.097,.022,.042,.024,-.15);
  a.box(blue,.24*k,.017*k,.184*k,0,y+.092*k,z-.158*k,-.22);
  a.box(black,.225*k,.008*k,.162*k,0,y+.081*k,z-.157*k,-.22);
  for (const sign of [-1,1]) {
    a.box(cyan,.012*k,.019*k,.129*k,sign*.138*k,y+.008*k,z,.05);
    a.box(blue,.046*k,.069*k,.22*k,sign*.08*k,y-.081*k,z-.112*k,-.26,-sign*.39);
    a.box(white,.045*k,.019*k,.193*k,sign*.083*k,y-.076*k,z-.115*k,-.26,-sign*.41);
  }
  a.box(navy,.105*k,.074*k,.064*k,0,y-.105*k,z-.191*k,.18);
  for (let i=-2;i<=2;i++) a.box(black,.009*k,.05*k,.012*k,i*.017*k,y-.1*k,z-.222*k,.18);
  const g = a.geometry();
  shapes.set(key,g);
  return g;
}

export function helmet(c, on) {
  const base = c.parts.cluster;
  if (!base?.isSkinnedMesh || !base.skeleton) return;
  let m = helmets.get(base);
  if (!on) { m?.removeFromParent(); return; }
  if (m?.parent === base && m.skeleton === base.skeleton && m.layers.mask === base.layers.mask) return;
  if (!m) {
    paint ??= new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.18});
    m = new THREE.SkinnedMesh(shell(c),paint);
    m.name = 'MX helmet';
    m.bindMode = base.bindMode;
    m.boundingSphere = base.boundingSphere;
    m.castShadow = m.receiveShadow = true;
    helmets.set(base,m);
  }
  // A cached shell may have missed an Ultra skeleton swap while parked.
  m.bind(base.skeleton,base.bindMatrix);
  m.layers.mask = base.layers.mask;
  base.add(m);
}
