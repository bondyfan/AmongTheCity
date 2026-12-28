import { DataTexture, LinearFilter, Mesh, PlaneGeometry } from 'three';

// Soft contact on the actual granite. Each footprint can fade and
// broaden independently as its caster lifts off the street.
export function contacts(parent,art) {
  const pixels=new Uint8Array(64*64*4).fill(255);
  for (let i=0;i<4096;i++) {
    const u=(i%64-31.5)/32, v=((i>>6)-31.5)/32;
    pixels[i*4+3]=255*Math.max(0,1-u*u-v*v)**2;
  }
  const fade=art.own(new DataTexture(pixels,64,64));
  fade.magFilter=fade.minFilter=LinearFilter;
  fade.needsUpdate=true;
  const shape=art.own(new PlaneGeometry());
  return (name)=>{
    const m=art.basic({color:0x17141b,map:fade,transparent:true,depthWrite:false});
    const mesh=new Mesh(shape,m);
    mesh.name=name;
    parent.add(mesh);
    return (x,z,heading,width,depth,opacity)=>{
      mesh.visible=opacity>.005;
      if (!mesh.visible) return;
      mesh.position.set(x,.36,z);
      mesh.rotation.set(-Math.PI/2,heading,0,'YXZ');
      mesh.scale.set(width,depth,1);
      m.opacity=opacity;
    };
  };
}
