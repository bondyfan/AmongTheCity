import * as T from 'three';

// One shared mesh for the entire crew, attached to the animated head socket.
let template;
function cap() {
  const pos=[],rgb=[],c=new T.Color();
  function add(shape,hex) {
    c.setHex(hex);
    const geo=shape.toNonIndexed();
    pos.push(...geo.attributes.position.array);
    for(let i=0;i<geo.attributes.position.count;i++)rgb.push(c.r,c.g,c.b);
    shape.dispose();geo.dispose();
  }
  add(new T.SphereGeometry(1,18,8,0,Math.PI*2,0,1.68).scale(.117,.112,.129),0x2d3230);
  add(new T.SphereGeometry(1,16,6).scale(.108,.009,.087).rotateX(-.11).translate(0,-.013,-.118),0x252928);
  for(const s of [-1,1]) {
    const arc=new T.QuadraticBezierCurve3(new T.Vector3(0,.01,-.133),
      new T.Vector3(s*.014,.102,-.125),new T.Vector3(s*.026,.01,-.133));
    add(new T.TubeGeometry(arc,9,.004,4,false),0xffbd16);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  return new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,emissive:0x101412}));
}
export function crewCap(cit) {
  template ??= cap();
  const mesh=template.clone(),s=(cit.headTop??1.78)/1.78;
  mesh.scale.setScalar(s);
  mesh.position.set(0,.135*s,-.012*s);
  cit.parts.headS.add(mesh);
  return mesh;
}
