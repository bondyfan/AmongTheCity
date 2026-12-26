import * as THREE from 'three';
import { Batch, sides, rubber, steel, charcoal } from '../../../../railfleet/geometry.js';
import { Labels, printMaterial } from '../../../../railfleet/lettering.js';
import { running } from '../../../../railfleet/gear.js';

const common = {vertexColors:true,side:THREE.DoubleSide};

// Reuse railfleet's wheels, suspension, door hardware and lettering.
// All additions live in the coach coordinate system, upstream of body tilt.
function equipment(spec) {
  const b = new Batch(), labels = new Labels();
  const cab = spec.front, x = cab-3.82, teal = 0x00b1d5;
  running(b,spec,false,3.14);
  b.box(spec.cabF-.05,1.48,0,.1,2.85,2.53,0x263645);
  b.box(x,1.55,0,2.61,.14,2.44,charcoal);
  b.box(x-.28,2.3,.42,.18,.98,.53,0x526576,.085);
  b.box(x-.32,2.736,.42,.2,.2,.41,0x253241);
  b.box(x,1.92,.42,.59,.16,.53,0x324354);
  b.box(cab-2.36,1.775,0,1.36,.22,2.18,charcoal);
  b.box(cab-2.37,1.894,0,1.41,.035,2.19,rubber);
  b.box(-3.1,.11,0,21.29,.108,2.69,charcoal);
  b.box(spec.back+.24,1.4,0,.09,2.99,2.56,0x36434f);
  b.box(spec.back+.09,1.3,0,.2,2.57,1.84,rubber);
  for (const s of sides) {
    b.box(cab-2.36,1.952,s*.44,.2,.2,.48,0x162534,-.26);
    b.box(cab-2.23,1.971,s*.44,.018,.112,.38,0x527481,-.26);
    b.box(cab-2.18,2.017,s*.93,.053,.27,.046,rubber);
    b.box(cab-2.18,2.161,s*.93,.079,.075,.084,steel);
    b.box(spec.mid,-.05,s*1.25,14.93,.426,.184,0x0d3345);
    for (let j=0;j<7;j++) {
      const px = spec.mid+(j-3)*2.12;
      b.box(px,-.055,s*1.346,2.09,.376,.05,teal);
      b.box(px,-.223,s*1.356,2.076,.033,.044,0x00738d);
      b.box(px+.85,.054,s*1.38,.114,.046,.017,steel);
      if (j%3===0) {
        b.box(px,-.032,s*1.377,1.233,.256,.013,rubber);
        for (let i=0;i<5;i++) b.box(px,-.128+i*.049,s*1.39,1.21,.021,.015,0x008598);
      }
    }
    for (const bogie of sides) {
      const p = spec.mid+bogie*spec.bogie;
      b.box(p,.078,s*1.285,3.735,.095,.154,0x162535);
      for (const a of sides) {
        b.rod([p+.75*a,.077,s*1.268],[p+1.24*a,-.234,s*1.245],.08,0x62707a);
        b.disc(p+1.24*a,-.22,s*1.258,.084,.084,0x82919b);
      }
    }
    const a = spec.doors[0]+.913;
    b.box(a,1.326,s*1.405,.111,.202,.03,rubber);
    b.disc(a,1.33,s*1.427,.085,.085,0x55dd9b);
    labels.add('2',a,2.3,s*1.414,.236,.315,0xffffff,s);
    labels.add('carrier',3.65,.747,s*1.412,2.45,.406,0x003869,s);
    labels.add('pendolino',.27,.739,s*1.412,2.81,.427,0x006a90,s);
    labels.add('CZ-ČD   73 54   20-91    230   RIC   51 t',-4.9,.51,s*1.41,2.91,.145,charcoal,s);
  }
  return {gear:b.finish(), lettering:labels.finish()};
}

// Keep the destination board, sliding doors, seats, saloon, driver and
// articulation of the real leading coach. No changes to shared fleet meshes.
export function fitCar(cab, lights, source) {
  const group = new THREE.Group();
  group.name = '681-blender';
  const ink = printMaterial();
  const gear = new THREE.MeshStandardMaterial({...common,metalness:.27,roughness:.48});
  const body = new THREE.MeshStandardMaterial(common);
  const glazing = new THREE.MeshStandardMaterial({...common,transparent:true,opacity:.77,
    metalness:.16,roughness:.11,depthWrite:false});
  const lamp = new THREE.MeshBasicMaterial(common);
  lamp.color.multiplyScalar(3.2);
  const materials = {body,glass:glazing,window:glazing,light:lamp,symbol:ink,serial:ink};
  function add(name,geometry,material) {
    if (!material) return;
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = '681-'+name;
    mesh.castShadow = material===body;
    if (material===glazing) mesh.renderOrder = 2;
    group.add(mesh);
  }
  for (const [kind,{index,attributes}] of Object.entries(source)) {
    if (!materials[kind]) continue;
    const geometry = new THREE.BufferGeometry();
    for (const [name,attr] of Object.entries(attributes)) geometry.setAttribute(name,attr);
    geometry.setIndex(index);
    add(kind,geometry,materials[kind]);
  }
  const kit = equipment(cab.spec);
  add('gear',kit.gear,gear);
  add('lettering',kit.lettering,ink);
  for (const name of ['shell','markings','windows','lamps','top lamp']) {
    const mesh = cab.model.getObjectByName(name);
    if (mesh) mesh.visible = false;
  }
  lights.position.set(-.164,-.011,0);
  lights.scale.z = .717/.749;
  cab.model.add(group);
  return () => {
    group.removeFromParent();
    for (const child of group.children) child.geometry.dispose();
    if (!ink) kit.lettering.dispose();
    for (const mat of [gear,body,glazing,lamp]) mat.dispose();
  };
}
