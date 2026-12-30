import { BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, MeshStandardMaterial, SkinnedMesh,
  Uint16BufferAttribute } from 'three';
import { Batch, paint, pos } from '../brozanska-ultra/gardens/geometry.js';
import { trimHG } from '../characters/hg-hair.js';

const tucked=new WeakMap();

// Keep the HG vertex buffers and the original draw for ordinary citizens.
// Only this instance hides the shorts and tucked shirt under the skirt.
export function tuckedShirt(source) {
  const body=trimHG(source);
  if (tucked.has(body)) return tucked.get(body);
  const p=body.attributes.position, ix=body.index.array;
  const visible=new ix.constructor(ix.length);
  let count=0;
  for (let i=0;i<ix.length;i+=3) {
    const a=ix[i], b=ix[i+1], c=ix[i+2];
    if (Math.min(p.getY(a),p.getY(b),p.getY(c))>.38 &&
        Math.max(p.getY(a),p.getY(b),p.getY(c))<.879 &&
        Math.max(Math.abs(p.getX(a)),Math.abs(p.getX(b)),Math.abs(p.getX(c)))<.265) continue;
    visible[count++]=a;
    visible[count++]=b;
    visible[count++]=c;
  }
  const g=new BufferGeometry();
  for (const [k,v] of Object.entries(body.attributes)) g.setAttribute(k,v);
  g.setIndex(new BufferAttribute(visible.subarray(0,count),1));
  g.userData=body.userData;
  tucked.set(body,g);
  body.addEventListener('dispose',function release() {
    body.removeEventListener('dispose',release);
    tucked.delete(body);
    g.dispose();
  });
  return g;
}

// Jana's wrap skirt follows her pelvis at the waistband. Cross-fade
// the two thigh transforms across each pleat, including the back seam.
export function wrapSkirt(body,rig) {
  const b=new Batch(), indices=[], weights=[], count=80;
  const bone=name=>rig.names.indexOf(name);
  const hips=bone('hips'), left=bone('thighL'), right=bone('thighR');
  const cloth=paint(0x263e43), border=paint(0xb78c65), selvedge=paint(0x5e8581);
  // Height, width radius, depth radius, centre, pleat depth and leg influence.
  const rings=[
    [.938,.145,.116,-.03,.001,0],
    [.922,.172,.143,-.029,.001,0],
    [.897,.183,.156,-.023,.001,0],
    [.855,.201,.166,-.016,.003,0],
    [.8,.214,.168,-.009,.004,0],
    [.74,.227,.172,-.005,.006,.18],
    [.64,.247,.18,.002,.01,.41],
    [.525,.267,.18,.018,.014,.61],
    [.422,.284,.198,.027,.016,.65],
    [.404,.286,.2,.028,.016,.65,selvedge],
    [.39,.288,.202,.028,.016,.65],
    [.384,.289,.203,.029,.016,.65,border],
    [.374,.29,.204,.03,.016,.65],
    [.347,.294,.209,.031,.017,.65,selvedge],
    [.333,.295,.211,.032,.017,.65],
  ];
  for (const [j,[height,width,depth,centre,ripple,leg,color]] of rings.entries()) {
    for (let i=0;i<=count;i++) {
      const t=i/count, a=t*2*Math.PI;
      const x=Math.sin(a),z=-Math.cos(a);
      const pleat=Math.sin(16*a+height);
      const p=pos(x*(width+ripple*pleat),height,centre+z*(depth+ripple*pleat));
      b.vertex(p,pos(x,0,z),color??cloth,t,height,.92+.08*pleat);
      const k=Math.max(0,Math.min(1,.5+x*.86));
      indices.push(hips,left,right,0);
      weights.push(1-leg,leg*(1-k),leg*k,0);
      if (j && i) {
        const d=weights.length/4-1, c=d-count-1;
        b.indices.push(c-1,c,d,c-1,d,d-1);
      }
    }
  }
  const g=b.finish();
  g.computeVertexNormals();
  g.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));
  g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  const mesh=new SkinnedMesh(g,new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.92}));
  mesh.bindMode='detached';
  mesh.bind(body.skeleton,new Matrix4());
  mesh.boundingSphere=body.boundingSphere;
  mesh.castShadow=true;
  return mesh;
}
