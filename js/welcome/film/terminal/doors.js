import * as THREE from 'three';

// SOR NS 12 has its doors painted into the same opaque draw as the rest of
// the hull. Split the real body triangles once, retaining the paint, glass,
// normals, finish and decal coordinates of every new edge on both renderers.
function split(poly, axis, at, sign) {
  const inside = [], outside = [];
  let a = poly.at(-1), da = (a[axis]-at)*sign;
  for (const b of poly) {
    const db = (b[axis]-at)*sign;
    if ((da<0)!==(db<0)) {
      const u = da/(da-db);
      const p = a.map((v,i)=>v+(b[i]-v)*u);
      inside.push(p);
      outside.push(p);
    }
    (db<0 ? outside : inside).push(b);
    a=b;
    da=db;
  }
  return [inside,outside];
}

function fan(list,poly) {
  for (let i=2;i<poly.length;i++) list.push(poly[0],poly[i-1],poly[i]);
}

function carve(tri, openings, hull, leaves, start=0) {
  for (let i=start;i<openings.length;i++) {
    const {z, width, index}=openings[i];
    if (tri.every(p=>p[0]<.95) || tri.every(p=>p[1]<.29) || tri.every(p=>p[1]>2.475) ||
        tri.every(p=>p[2]<z-width) || tri.every(p=>p[2]>z+width)) continue;
    let panel=tri;
    for (const [axis,at,s] of [[0,.95,1],[1,.29,1],[1,2.475,-1],[2,z-width,1],[2,z+width,-1]]) {
      const [inset,rest]=split(panel,axis,at,s);
      // One long side window can span both doors. Only the part aft
      // of this opening can still intersect the next one.
      if (axis===2 && s<0 && rest.length>=3 && i+1<openings.length)
        carve(rest,openings,hull,leaves,i+1);
      else fan(hull,rest);
      panel=inset;
      if (panel.length<3) return;
    }
    const [aft,fore]=split(panel,2,z,1);
    fan(leaves[index],fore);
    fan(leaves[index+1],aft);
    return;
  }
  fan(hull,tri);
}

export function separateDoors(mesh, openings, hinges, own) {
  const source = mesh.geometry;
  const attributes = Object.entries(source.attributes);
  const points = Array.from({length:source.attributes.position.count},(_,i)=>{
    const p = [];
    for (const [,a] of attributes)
      for (let k=0;k<a.itemSize;k++) p.push(a.array[i*a.itemSize+k]);
    return p;
  });
  const leaves = hinges.map(()=>[]), hull = [];
  const idx=source.index?.array;
  const point=i=>points[idx ? idx[i] : i];
  for (let i=0;i<(idx?.length ?? points.length);i+=3)
    carve([point(i),point(i+1),point(i+2)],openings,hull,leaves);
  if (!leaves.some(v=>v.length)) return;
  function geometry(vertices) {
    const geo=own(new THREE.BufferGeometry());
    const ids = new Map(), index = [];
    for (const p of vertices) {
      if (!ids.has(p)) ids.set(p,ids.size);
      index.push(ids.get(p));
    }
    geo.setIndex(index);
    let offset=0;
    for (const [name,a] of attributes) {
      const data = new a.array.constructor(ids.size*a.itemSize);
      for (const [p,i] of ids)
        for (let k=0;k<a.itemSize;k++) data[i*a.itemSize+k]=p[offset+k];
      geo.setAttribute(name,new THREE.BufferAttribute(data,a.itemSize,a.normalized));
      offset+=a.itemSize;
    }
    return geo;
  }
  mesh.geometry=geometry(hull);
  leaves.forEach((v,i)=>{
    if (!v.length) return;
    const leaf=new THREE.Mesh(geometry(v),mesh.material);
    leaf.position.copy(hinges[i].position).negate();
    leaf.castShadow=leaf.receiveShadow=true;
    hinges[i].add(leaf);
  });
}
