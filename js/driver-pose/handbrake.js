import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { cabinMaterial } from '../cabin-light.js';

// Radial profiles in millimetres. The leather grip, collars and push button
// share one moving mesh. The gaiter stays on the transmission tunnel.
const trim = cabinMaterial(new MeshStandardMaterial({ vertexColors:true, roughness:.64 }));
const hide = 0x303239, seam = 0x57595c, metal = 0xbfc6cc, recess = 0x12141a;
function lathe(profile) {
  const pos=[], colors=[], ix=[], tint=new Color(), n=20;
  for (const [depth,radius,color] of profile) {
    const start=pos.length/3;
    for (let i=0;i<n;i++) {
      const t=2*Math.PI*i/n;
      pos.push(Math.cos(t)*radius*.001, Math.sin(t)*radius*.001, -depth*.001);
      tint.setHex(color).multiplyScalar(i===0 || i===10 ? .74 : 1);
      colors.push(tint.r,tint.g,tint.b);
      const a=start+i, b=start+(i+1)%n;
      if (start) ix.push(a-n,a,b,b,b-n,a-n);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  return geo;
}
let boot, handle;
export function handbrake(eye, spec, side) {
  boot ??= lathe([[0,44,recess],[39,44,recess],[46,43,seam],[48,40,hide],[55,38,hide],
    [62,39,seam],[64,39,hide],[71,33,hide],[78,34,seam],[86,27,hide],[90,0,recess]]);
  handle ??= lathe([[-17,0,recess],[-16,22,recess],[46,21,hide],[100,13,recess],
    [109,15,metal],[113,15,metal],[116,19,hide],[123,20,seam],[132,19,hide],
    [213,18,hide],[226,19,seam],[233,18,hide],[236,17,recess],[237,9,recess],
    [237,8,metal],[249,8,metal],[251,6,metal],[252,0,metal]]);
  const group=new Group(), base=new Mesh(boot,trim), lever=new Mesh(handle,trim);
  group.name='Parking brake';
  group.position.set(-side*.087, Math.max(spec.floorY+.362,eye.y-.53), eye.z-.061);
  base.rotation.x=Math.PI/2;
  base.scale.set(.85,1.42,(group.position.y-spec.floorY-.212)/.08);
  base.position.y=spec.floorY+.212-group.position.y;
  group.add(base,lever);
  const contact=new Vector3();
  return { group, lever, contact, move(pull) {
    lever.rotation.x=.116+.56*pull;
    contact.set(0,0,-.178).applyQuaternion(lever.quaternion).add(group.position);
  }};
}
