import * as T from 'three';

// One shared tumbler with a thick base, liquid, a highlight and a thin lip.
// The clear parts let the surrounding light and the hand show through.
export function tumblers() {
  const profile=[
    [0,-.049,0x765741,.8],[.036,-.049,0xd4bb97,.72],
    [.037,-.042,0x867c77,.45],[.037,-.035,0x7d390d,.89],
    [.041,.028,0xcd6b17,.86],[.041,.032,0xf5c05e,.9],
    [.041,.035,0x797593,.23],[.042,.059,0xb6bacb,.3],
    [.042,.061,0xffedcc,.94],[.041,.063,0xffdab2,.8],
    [.039,.059,0x8e8491,.31],[.038,.031,0xe89b38,.72],[0,.031,0xce7b19,.77],
  ];
  const shape=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),16);
  const colors=[],tint=new T.Color();
  for(let i=0;i<shape.attributes.position.count;i++) {
    const [,,color,alpha]=profile[i%profile.length];
    tint.set(color);
    if([1,6,12].includes(Math.floor(i/profile.length)))tint.lerp(new T.Color(0xffecc8),.28);
    colors.push(tint.r,tint.g,tint.b,alpha);
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  shape.boundingSphere=new T.Sphere(new T.Vector3(),.72);
  const mat=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,toneMapped:false});
  const centre=new T.Vector3();
  return {
    give(c) {
      const glass=new T.Mesh(shape,mat),wrist=c.parts.handR;
      glass.position.set(.13,1.23,-.36);
      glass.name='DupleX / tumbler';
      // The citizen populates the hand socket during its opaque pass.
      // Follow this frame's palm but keep the tumbler upright in gravity.
      glass.onBeforeRender=()=>{
        wrist.updateWorldMatrix(true,false);
        centre.set(-.028,-.078,-.01).applyMatrix4(wrist.matrixWorld);
        glass.matrixWorld.makeTranslation(centre.x,centre.y,centre.z);
      };
      c.group.add(glass);
      return glass;
    },
    dispose(){shape.dispose();mat.dispose();},
  };
}
