import * as THREE from 'three';

// Shared vertex-coloured fittings. Only the hinges and the lid move separately.
const cache = new Map();
let paint;
function fitting(key, make) {
  if (!cache.has(key)) {
    const positions = [], normals = [], colors = [], c = new THREE.Color();
    const box = (color,x,y,z,w,h,d,angle=0) => {
      const g = new THREE.BoxGeometry(w,h,d).rotateY(angle).translate(x,y,z);
      c.setHex(color);
      for (const i of g.index.array) {
        const a = i*3, p = g.attributes.position.array, n = g.attributes.normal.array;
        positions.push(p[a],p[a+1],p[a+2]);
        normals.push(n[a],n[a+1],n[a+2]);
        colors.push(c.r,c.g,c.b);
      }
      g.dispose();
    };
    make(box);
    const geo = new THREE.BufferGeometry();
    for (const [k,v] of [['position',positions],['normal',normals],['color',colors]])
      geo.setAttribute(k,new THREE.Float32BufferAttribute(v,3));
    cache.set(key,geo);
  }
  paint ??= new THREE.MeshStandardMaterial({vertexColors:true, roughness:.54, metalness:.16});
  const m = new THREE.Mesh(cache.get(key),paint);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const gold = 0xcda564, wood = 0x502417, trim = 0x874934, steel = 0xd1d7de;
const dark = 0x192331, orange = 0xff841b;

export function makeLitter(funeral) {
  const bed = new THREE.Group();
  bed.name = funeral ? 'Rakev' : 'Nosítka';
  if (!funeral) {
    bed.add(fitting('stretcher', box => {
      box(dark,0,-.045,0,.62,.09,1.96);
      box(0x3498ab,0,.015,0,.58,.055,1.91);
      box(0xe4eeed,0,.055,.68,.49,.065,.37);
      for (const side of [-1,1]) {
        box(orange,side*.327,-.035,0,.055,.06,2.25);
        box(steel,side*.334,.16,0,.029,.03,.92);
        for (const end of [-1,1]) {
          box(steel,side*.334,.073,end*.44,.027,.196,.03);
          box(dark,side*.327,-.035,end*1.04,.061,.064,.18);
          box(steel,side*.26,-.102,end*.67,.03,.08,.04);
          box(dark,side*.26,-.153,end*.67,.055,.07,.08);
        }
      }
    }));
  } else {
    bed.add(fitting('coffin', box => {
      box(wood,0,-.037,0,.714,.075,2.04);
      box(0xe1c7a6,0,.003,0,.645,.03,1.98);
      for (const side of [-1,1]) {
        box(wood,.34*side,.143,0,.038,.31,2.01);
        box(wood,0,.143,side*.99,.69,.31,.05);
        for (const y of [-.008,.278]) {
          box(trim,.352*side,y,0,.034,.036,2.04);
          box(trim,0,y,side*1.012,.714,.036,.03);
        }
        for (const z of [-.67,0,.67]) {
          box(gold,.389*side,.14,z,.028,.03,.25);
          for (const sign of [-1,1]) box(gold,.375*side,.14,z+.11*sign,.048,.052,.025);
        }
      }
    }));
    const lid = fitting('lid', box => {
      box(trim,.36,0,0,.732,.055,2.065);
      box(wood,.36,.04,0,.645,.046,1.963);
      box(gold,.36,.066,.26,.034,.01,.51);
      box(gold,.36,.066,.36,.29,.01,.034);
    });
    lid.position.set(.36,.318,0);
    lid.scale.x = -1;
    bed.add(lid);
    bed.userData.lid = lid;
  }
  return bed;
}

export function cargoDoors(car, funeral) {
  const group = new THREE.Group();
  group.position.set(0,.52,2.425);
  const inside = fitting('van-inside', box => {
    box(0x101419,0,.665,0,1.55,1.33,.038);
    box(steel,0,.008,.083,1.6,.05,.22);
    for (const x of [-.71,.71]) box(0xb9cce0,x,.68,.025,.02,1.29,.014);
  });
  group.add(inside);
  const hinges = [];
  for (const sign of [-1,1]) {
    const hinge = new THREE.Group();
    hinge.position.set(.785*sign,0,.05);
    const door = fitting(funeral ? 'black-door' : 'white-door', box => {
      box(funeral ? 0x16161b : 0xe7eeed,.386,.664,0,.773,1.326,.075);
      box(0x344452,.378,.963,0,.623,.545,.094);
      box(funeral ? gold : 0xe53a1a,.385,.24,0,.77,funeral ? .025 : .2,.085);
      box(dark,.695,.495,0,.041,.19,.12);
    });
    door.scale.x = -sign;
    hinge.add(door);
    hinges.push(hinge);
    group.add(hinge);
  }
  (car.mesh.userData?.body ?? car.mesh).add(group);
  return {
    set(k) {
      group.visible = k>0;
      hinges[0].rotation.y = -1.84*k;
      hinges[1].rotation.y = 1.84*k;
    },
    remove() { group.removeFromParent(); },
  };
}
