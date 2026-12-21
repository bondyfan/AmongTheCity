import { BufferGeometry, Color, DoubleSide, Euler, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial } from 'three';

// Fitted to the bridge, temples and ears of the f02 head, in bind metres.
// One draw for both lenses, rims and arms, only on the daylight variant.
function glasses() {
  const pos = [], colors = [], indices = [];
  const ink = new Color(0x39211b), gold = new Color(0xcb9251);
  function point(x,y,z,c) {
    colors.push(c.r,c.g,c.b);
    return pos.push(x,y,z)/3-1;
  }
  function strip(a,b,c,d) { indices.push(a,b,d,b,c,d); }
  function wire(path, radius, color) {
    for (let i=0;i<path.length;i++) {
      const [x,y,z] = path[i];
      for (let j=0;j<6;j++) {
        const a = j*Math.PI/3, r = radius*Math.sin(a);
        const k = point(x+r, y+radius*Math.cos(a), z+r, color);
        const next = j===5 ? k-5 : k+1;
        if (i) strip(k-6,next-6,next,k);
      }
    }
  }
  const lens = new Color();
  for (const sign of [-1,1]) {
    const center = point(.036*sign,1.614,-.067,lens.setHex(0x352c2a));
    for (let i=0;i<=24;i++) {
      const a=i*Math.PI/12, v=Math.sin(a), u=Math.cos(a)*(1+.12*v);
      let k;
      for (const r of [.88,1,1.02]) {
        const x = .036+.031*r*u, y = 1.614+.022*r*v;
        const z = -.067 + .010*u + .004*v*v + (r===1 ? -.002 : 0);
        const c = r<1 ? lens.setHex(v>.2 ? 0x23252a : 0x6a4834) : i===1 ? gold : ink;
        k=point(sign*x,y,z,c);
      }
      if (!i) continue;
      indices.push(center,k-5,k-2);
      strip(k-5,k-4,k-1,k-2);
      strip(k-4,k-3,k,k-1);
    }
    wire([[.064*sign,1.624,-.057],[.073*sign,1.623,-.041],
      [.078*sign,1.612,.029],[.075*sign,1.596,.051]],.0023,ink);
  }
  wire([[-.010,1.623,-.076],[0,1.624,-.078],[.010,1.623,-.076]],.0019,gold);
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function frames(mesh) {
  const geometry = glasses();
  const material = new MeshStandardMaterial({vertexColors:true, roughness:.37, metalness:.16, side:DoubleSide});
  return mount(mesh, geometry, material, 'Sluneční brýle');
}

export function mount(mesh, geometry, material, name) {
  const accessory = new Mesh(geometry,material);
  accessory.name=name;
  // Re-entering Míru can attach hair after fpHideSelf has hidden the head.
  accessory.layers.mask=mesh.layers.mask;
  accessory.frustumCulled=false;
  accessory.renderOrder=mesh.renderOrder+1;
  accessory.matrixAutoUpdate=false;
  mesh.add(accessory);
  const rot = new Matrix4(), e = new Euler(0,0,0,'YXZ');
  function turn(pivot, pitch, yaw, roll) {
    rot.makeRotationFromEuler(e.set(pitch,yaw,roll));
    const a=rot.elements, {x,y,z}=pivot;
    rot.setPosition(x-a[0]*x-a[4]*y-a[8]*z,y-a[1]*x-a[5]*y-a[9]*z,z-a[2]*x-a[6]*y-a[10]*z);
    accessory.matrix.premultiply(rot);
  }
  return {
    accessory,
    // Called after the body resolves and before the later accessory draw.
    follow(crown, head, hip, pose) {
      accessory.matrix.copy(crown);
      turn(head,pose.y,pose.x,0);
      turn(hip,pose.z,0,pose.w);
      accessory.matrixWorld.multiplyMatrices(mesh.matrixWorld,accessory.matrix);
    },
    dispose() {
      accessory.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
