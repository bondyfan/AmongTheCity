import * as T from 'three';
import { Soup } from '../carbody.js';
import { RANGER_BED, RANGER_TUB_HALF_GAP } from '../ranger-bed.js';

// One vertex-coloured draw per visible kit, shared across open boots.
export function kitModel() {
  const kit = new Soup(true);
  const paint = hex => ({ c: new T.Color(hex).toArray(), r: .68, m: 0 });
  const orange = paint(0xff7110), edge = paint(0xe14508), thread = paint(0xffb52b);
  const steel = paint(0xc9d2d3), dark = paint(0x282b30), blue = paint(0x146bbb);
  const box = (mat, x,y,z, w,h,d, tilt=0) =>
    kit.add(new T.BoxGeometry(w,h,d).rotateZ(tilt).translate(x,y,z),mat);
  const axle = (mat,x,y,z,r,len) =>
    kit.add(new T.CylinderGeometry(r,r,len,12).rotateX(Math.PI/2).translate(x,y,z),mat);

  // Two lengths of 50 mm webbing folded back on themselves. Alternate
  // ends are rounded, with a dark line between the compressed layers.
  for (const z of [-.029,.029]) {
    for (let i=0; i<10; i++) {
      const y=.005+i*.009, side=i%2 ? 1 : -1;
      box(i%2 ? orange : edge,0,y,z,.234,.008,.05);
      axle(orange,side*.117,y,z,.006,.05);
    }
    for (const s of [-1,1]) box(thread,0,.091,z+s*.021,.226,.002,.003);
  }
  for (const x of [-.073,.051]) {
    box(dark,x,.047,0,.024,.094,.114);
    box(blue,x,.095,0,.019,.002,.055);
    box(steel,x,.096,.008,.013,.002,.018);
  }
  // The loose end passes through the spool between paired stamped cheeks.
  box(orange,-.009,.095,0,.133,.006,.042);
  axle(dark,.067,.112,0,.018,.059);
  for (const s of [-1,1]) {
    box(steel,.029,.112,s*.024,.106,.021,.005);
    box(steel,-.004,.137,s*.031,.151,.012,.006,-.34);
    for (let i=0;i<12;i++) {
      const a=i*Math.PI/6;
      box(dark,.067+.017*Math.cos(a),.112+.017*Math.sin(a),s*.034,.007,.008,.006,a+.28);
    }
    axle(steel,.067,.112,s*.032,.012,.012);
    axle(dark,.067,.112,s*.039,.006,.004);
  }
  box(steel,.04,.133,0,.022,.005,.076,-.5);
  axle(steel,-.021,.113,0,.008,.056);
  axle(dark,-.075,.162,0,.013,.084);
  box(steel,.004,.137,0,.025,.006,.049,-.34);
  const geometry = kit.build();
  const material = new T.MeshStandardMaterial({vertexColors:true, roughness:.66});
  return { geometry, material };
}

export function placeKit(model, car, spec) {
  const mesh = new T.Mesh(model.geometry,model.material);
  mesh.name = 'trunk-tie-down-kit';
  mesh.castShadow = mesh.receiveShadow = true;
  const bed = car.kind === 'ranger';
  const { floor, back, halfWidth } = RANGER_BED;
  const width = bed ? Math.min(halfWidth,RANGER_TUB_HALF_GAP) : spec.width;
  mesh.position.set(width-.23,bed ? floor+.012 : spec.floor+.006,(bed ? back : spec.tail)-.32);
  mesh.rotation.y = -.16;
  car.mesh.userData.body.add(mesh);
  return mesh;
}
