import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { rng } from '../../seeded.js';

// Coordinates relative to the junction, with the grades measured on the
// actual triangles (the terrain under the road is several decimetres lower).
export function ironwork() {
  const pos = [], colors = [], c = new Color(), random = rng(141571338);
  let u, v, y, grade, ca, sa;
  function site(x, z, height, pitch, angle) {
    u = x; v = z; y = height; grade = pitch;
    ca = Math.cos(angle); sa = Math.sin(angle);
  }
  function point(x, z, h) {
    const s = x*ca-z*sa;
    return [u+s, y+grade*s+h, v+x*sa+z*ca];
  }
  function tri(a,b,d,col) {
    pos.push(...a,...b,...d);
    c.setHex(col).multiplyScalar(.88+.21*random());
    for (let k=0;k<3;k++) colors.push(c.r,c.g,c.b);
  }
  function quad(a,b,d,e,col) {
    tri(a,b,d,col);
    tri(a,d,e,col);
  }
  // Bevelled bars and shoulders. The black recess lies just above the
  // asphalt. Adjacent solid iron really does rise above the slots.
  function bar(x,z,w,d,bottom,top,col) {
    const ring = (r,h) => [
      point(x-w+r,z-d+r,h),point(x-w+r,z+d-r,h),
      point(x+w-r,z+d-r,h),point(x+w-r,z-d+r,h),
    ];
    const lo = ring(0,bottom), hi = ring(Math.min(.003,w*.3,d*.3),top);
    quad(...hi,col);
    if (bottom === top) return;
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      quad(lo[i],lo[j],hi[j],hi[i],0x493a31);
    }
  }
  function grate(base) {
    bar(0,0,.313,.199,base,base,0x211c1a);
    for (const sign of [-1,1]) {
      bar(0,sign*.174,.306,.019,base,base+.009,0x72594a);
      bar(sign*.286,0,.018,.156,base,base+.01,0x796456);
      bar(0,sign*.143,.268,.009,base,base+.009,0x665145);
    }
    for (let i=-5;i<=5;i++)
      bar(i*.049,0,.011,.135,base,base+.011,random()<.45 ? 0x796355 : 0x6a5449);
  }
  site(-2.76,4.75,221.926,.006,.50);
  grate(.004);
  // Saddle the existing coarse grate, including its 8 mm ribs.
  site(-7.078,-3.983,221.884,.008,0);
  grate(.016);

  site(.75,-1.13,221.942,.004,.29);
  function circle(r,h,i) {
    const a=i*(Math.PI/24);
    return point(Math.cos(a)*r,Math.sin(a)*r,h);
  }
  function ring(a,h,b,k,col) {
    for(let i=0;i<48;i++)
      quad(circle(a,h,i),circle(b,k,i),circle(b,k,i+1),circle(a,h,i+1),col);
  }
  ring(.355,.002,.341,.007,0x443630);
  ring(.341,.007,.32,.01,0x786355);
  ring(.32,.01,.309,.006,0x3e3029);
  ring(.309,.006,.301,.012,0x856d5b);
  ring(.301,.012,.291,.011,0x997d67);
  ring(.291,.011,.079,.011,0x644d42);
  ring(.079,.011,.066,.015,0x997c64);
  ring(.066,.015,.001,.012,0x70584a);
  for (let j=-6;j<=6;j++) for(let i=-6;i<=6;i++) {
    const x=i*.042,z=j*.042,r=Math.hypot(x,z);
    if (r<.098 || r>.271 || (j===0 && Math.abs(i)>4)) continue;
    const a=(i+j)%2===0;
    bar(x,z,a ? .014 : .006,a ? .006 : .014,.011,.015,0x806f60);
  }
  for(const s of [-1,1]) bar(.234*s,0,.031,.011,.012,.012,0x291e19);
  const geo = new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function fittings(group) {
  const geo = ironwork();
  const mat = new MeshStandardMaterial({ vertexColors:true, roughness:.74, metalness:.24 });
  const mesh = new Mesh(geo,mat);
  mesh.name = 'Brozanská cast iron';
  mesh.position.set(1618.75,0,-3755.06);
  mesh.rotation.y = -Math.atan2(.1987,.98005);
  mesh.receiveShadow = true;
  group.add(mesh);
  return {
    update({ wet, snow },weight) {
      mat.roughness = .74-.43*wet+.17*snow;
      mat.color.setScalar(1-.42*wet+.96*snow);
      mesh.visible = weight>.12;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
