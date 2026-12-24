import { material } from './materials.js';

// A batch per site and surface family, in local metres for both shading
// and collision. No objects per board, reed, stone or length of fencing.
export function builder(T, root, ground) {
  const cube = new T.BoxGeometry(), tube = new T.CylinderGeometry(.5,.5,1,7);
  const rock = new T.IcosahedronGeometry(.5);
  const tint = new T.Color(), n = new T.Vector3(), p = new T.Vector3(), e = new T.Euler();
  const tmp = new T.Vector3(), edge = new T.Vector3();
  const solids = [], batches = new Map(), clock = { value:new T.Vector2() };
  let zone = '', seed = 3851401;
  const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  function batch(kind) {
    const key = zone + ' / ' + kind;
    if (!batches.has(key)) batches.set(key,{ kind, pos:[], norm:[], rgb:[], uv:[], idx:[] });
    return batches.get(key);
  }
  function shape(geo,x,y,z,w,h,d,col,kind='solid',rx=0,ry=0,rz=0) {
    const b = batch(kind), start = b.pos.length / 3;
    const {position, normal, uv} = geo.attributes;
    e.set(rx,ry,rz,'YXZ');
    tint.setHex(col);
    for (let i=0; i<position.count; i++) {
      p.fromBufferAttribute(position,i);
      p.set(p.x*w,p.y*h,p.z*d).applyEuler(e);
      n.fromBufferAttribute(normal,i);
      const side = Math.abs(n.x)>.7, top = Math.abs(n.y)>.7;
      n.set(n.x/w,n.y/h,n.z/d).normalize().applyEuler(e);
      b.pos.push(p.x+x,p.y+y,p.z+z);
      b.norm.push(n.x,n.y,n.z);
      b.rgb.push(tint.r,tint.g,tint.b);
      b.uv.push(uv.getX(i)*(side?d:w)+x+z,uv.getY(i)*(top?d:h)+y);
    }
    if (geo.index) for (const i of geo.index.array) b.idx.push(start+i);
    else for (let i=0; i<position.count; i++) b.idx.push(start+i);
  }
  function face(points,col,kind='solid',uv) {
    const b=batch(kind), start=b.pos.length/3, [a,c,d]=points;
    tmp.fromArray(a);
    n.fromArray(c).sub(tmp).cross(edge.fromArray(d).sub(tmp)).normalize();
    tint.setHex(col);
    for (let i=0; i<points.length; i++) {
      const v=points[i];
      b.pos.push(...v);
      b.norm.push(n.x,n.y,n.z);
      b.rgb.push(tint.r,tint.g,tint.b);
      b.uv.push(...(uv?.[i] ?? [v[0],v[2]]));
    }
    b.idx.push(start,start+1,start+2);
    if (points.length===4) b.idx.push(start+2,start+3,start);
  }
  function rod(a,b,d,col,kind) {
    const [x,y,z]=a, dx=b[0]-x, dy=b[1]-y, dz=b[2]-z;
    shape(tube,x+dx/2,y+dy/2,z+dz/2,d,Math.hypot(dx,dy,dz),d,col,kind,
      Math.atan2(Math.hypot(dx,dz),dy),Math.atan2(dx,dz));
  }
  const solid=(x,y,z,w,h,d)=>solids.push({x0:x-w/2,x1:x+w/2,y0:y-h/2,y1:y+h/2,z0:z-d/2,z1:z+d/2});
  function block(x,y,z,w,h,d,...args) {
    shape(cube,x,y,z,w,h,d,...args);
    solid(x,y,z,w,h,d);
  }
  function finish() {
    for (const g of [cube,tube,rock]) g.dispose();
    for (const [name,b] of batches) {
      const geo=new T.BufferGeometry();
      for (const [key,arr,size] of [['position',b.pos,3],['normal',b.norm,3],['color',b.rgb,3],['uv',b.uv,2]])
        geo.setAttribute(key,new T.Float32BufferAttribute(arr,size));
      geo.setIndex(b.idx);
      const mesh=new T.Mesh(geo,material(T,b.kind,clock));
      mesh.name=name;
      mesh.castShadow=['solid','wood','leaves'].includes(b.kind);
      mesh.receiveShadow=true;
      geo.computeBoundingSphere();
      root.add(mesh);
    }
    batches.clear();
    return {solids,clock};
  }
  return {zone:name=>{zone=name;}, box:(...a)=>shape(cube,...a), stone:(...a)=>shape(rock,...a),
    face, rod, solid, block, finish, rand, ground};
}
