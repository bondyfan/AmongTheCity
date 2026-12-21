import * as THREE from 'three';

// The pitched skin and chimneys are a single triangle soup in world space.
// Subtract a convex column over the lost deck. Emit the outside of each cut
// and pass only the inside to the next plane, retaining both sets of UVs.
export function cutRoof(mesh, x, z, radius) {
  const geo = mesh.geometry, pos = geo.attributes.position;
  if (!pos || !radius) return;
  const attrs = Object.entries(geo.attributes);
  const out = attrs.map(() => []);
  const vertex = i => {
    const v = [pos.getX(i), pos.getZ(i), pos.getY(i)];
    for (const [,a] of attrs) for (let j = 0; j < a.itemSize; j++) v.push(a.array[i*a.itemSize+j]);
    return v;
  };
  function write(v) {
    let k = 3;
    for (let i = 0; i < attrs.length; i++) {
      for (let j = 0; j < attrs[i][1].itemSize; j++) out[i].push(v[k++]);
    }
  }
  const planes = [];
  const lip = mesh.userData.brokenLip ??= [];
  for (let i = lip.length - 1; i >= 0; i--)
    if (Math.hypot(lip[i].x-x, lip[i].z-z) <= radius) lip.splice(i,1);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    planes.push([Math.cos(angle), Math.sin(angle), radius * (i%2 ? .91 : 1)]);
  }
  for (let i = 0; i < pos.count; i += 3) {
    const tri = [vertex(i), vertex(i+1), vertex(i+2)];
    let poly = tri;
    const kept = [];
    for (const [nx,nz,d] of planes) {
      const side = v => (v[0]-x)*nx + (v[1]-z)*nz - d;
      if (poly.every(v => side(v) <= 0)) continue;
      if (poly.every(v => side(v) >= 0)) { poly = []; break; }
      const inside = [], outside = [];
      let a = poly.at(-1), da = side(a);
      for (const b of poly) {
        const db = side(b);
        if ((da < 0) !== (db < 0)) {
          const t = da / (da-db);
          const edge = a.map((v,j) => v + t*(b[j]-v));
          inside.push(edge);
          outside.push(edge);
        }
        (db < 0 ? inside : outside).push(b);
        a = b;
        da = db;
      }
      kept.push(outside);
      poly = inside;
    }
    // Untouched faces must not be subdivided on every subsequent hit.
    if (!poly.length) { tri.forEach(write); continue; }
    // Sample the intersected edges of the actual slope. Do not scatter
    // rafters along seams between two triangles or on vertical chimneys.
    if (geo.attributes.normal.getY(i) > .3) {
      for (let j = 0; j < poly.length && lip.length < 190; j++) {
        const a = poly[j], b = poly[(j+1)%poly.length];
        const cut = planes.find(([nx,nz,d]) =>
          Math.abs((a[0]-x)*nx+(a[1]-z)*nz-d) < .001 &&
          Math.abs((b[0]-x)*nx+(b[1]-z)*nz-d) < .001);
        if (!cut) continue;
        const n = Math.ceil(Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) * 5);
        for (let k = 0; k < n && lip.length < 190; k++) {
          const t = (k+.5)/n;
          lip.push({x:a[0]+(b[0]-a[0])*t, z:a[1]+(b[1]-a[1])*t,
            y:a[2]+(b[2]-a[2])*t, yaw:Math.atan2(cut[0],cut[1])});
        }
      }
    }
    for (const face of kept) for (let j = 2; j < face.length; j++) {
      write(face[0]); write(face[j-1]); write(face[j]);
    }
  }
  const next = new THREE.BufferGeometry();
  for (let i = 0; i < attrs.length; i++) {
    const [name,a] = attrs[i];
    next.setAttribute(name, new THREE.Float32BufferAttribute(out[i], a.itemSize));
  }
  mesh.geometry = next;
  geo.dispose();
}

// A bounded batch of broken masonry and splinters attached to surviving
// panels. Coordinates are relative to the actual edge facing the breach.
const limit = 800;
const mat = new THREE.Matrix4(), tint = new THREE.Color();
export function tornEdges(model, geometry, material) {
  const lip = model._roof?.userData.brokenLip ?? [];
  let mesh = model._edges, count = 0;
  if (!mesh) {
    if (!lip.length && !model.pieces.some(p => p.cut && !p.dead)) return;
    mesh = model._edges = new THREE.InstancedMesh(geometry, material, limit);
    mesh.boundingSphere = model._sphere;
    mesh.castShadow = mesh.receiveShadow = true;
    model.group.add(mesh);
  }
  for (const point of lip) {
    const beam = count % 4 === 1;
    mat.makeRotationY(point.yaw).multiply(tilt.makeRotationX(.38 * Math.sin(count*5)));
    mat.scale(size.set(beam ? .14 : .34, beam ? .19 : .12, beam ? 1.65 : .55));
    mat.setPosition(point.x,point.y-.08,point.z);
    mesh.setMatrixAt(count,mat);
    mesh.setColorAt(count++,tint.setHex(beam ? 0x51341d : 0x764535));
  }
  for (let i = 0; i < model.pieces.length && count < limit; i++) {
    const p = model.pieces[i];
    if (p.dead || !p.cut) continue;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const dx = p.cut.x-p.x, dz = p.cut.z-p.z, dy = p.cut.y-p.y;
    const u = c*dx-s*dz, v = s*dx+c*dz;
    const slab = p.kind !== 'ext';
    const vertical = !slab && Math.abs(dy) > Math.abs(u);
    let seed = i * 31 + 79;
    const rnd = () => ((seed = Math.imul(seed,1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    const n = Math.min(20, Math.ceil(8 * (vertical || slab ? p.hx : p.hy)) + 2);
    for (let j = 0; j < n && count < limit; j++) {
      const t = 2 * (j + rnd()) / n - 1;
      const along = slab && Math.abs(v) > Math.abs(u);
      const a = (vertical || along ? t : Math.sign(u)) * p.hx;
      const b = (slab ? (along ? Math.sign(v) : t) : rnd() * 2 - 1) * p.hz;
      const h = (slab ? rnd()*2-1 : vertical ? Math.sign(dy) : t) * p.hy;
      const beam = slab && j%5 === 0;
      mat.makeRotationY(p.yaw).multiply(tilt.makeRotationX((rnd()-.55)*1.25));
      mat.scale(size.set(.15+rnd()*.38, beam ? .07 : .08+rnd()*.19, beam ? .9+rnd() : .19+rnd()*.28));
      mat.setPosition(p.x+c*a+s*b, p.y+h, p.z-s*a+c*b);
      mesh.setMatrixAt(count, mat);
      tint.setHex(beam ? 0x594334 : slab ? 0x786d5e : j%3 ? 0x985e43 : p.col);
      mesh.setColorAt(count++, tint.multiplyScalar(.36+rnd()*.65));
    }
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
}
const tilt = new THREE.Matrix4(), size = new THREE.Vector3();

// A shallow bed of plaster and bricks remains until the building is repaired.
// Lay it down over time under the actual broken wall, separate from the
// limited pool of tumbling fragments so later hits cannot erase the pile.
const capacity = 520;
export function settleRubble(model, dt) {
  const fall = model._fall;
  fall.t += dt;
  if (fall.t < .46) return;
  const debris = model.fx.debris;
  let mesh = model._rubble;
  if (!mesh) {
    mesh = model._rubble = new THREE.InstancedMesh(debris.mesh.geometry, debris.mesh.material, capacity);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.userData.cursor = 0;
    model.group.add(mesh);
  }
  const end = Math.min(fall.size, Math.floor((fall.t-.46)*fall.size));
  const rnd = () => ((fall.seed = Math.imul(fall.seed,1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  while (fall.i < end) {
    const p = fall.walls[Math.floor(rnd()*fall.walls.length)];
    const along = (rnd()-.5)*3, across = (rnd()-.5)*6;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const x = p.x + c*along + s*across, z = p.z - s*along + c*across;
    const scale = 1-Math.abs(across)/4;
    const plank = fall.i%17 === 0;
    const height = (.11 + rnd()*.36)*scale;
    mat.makeRotationY(rnd()*6.28).multiply(tilt.makeRotationX((rnd()-.5)*1.3));
    mat.scale(size.set(plank ? 1.65 : scale*(.43+rnd()*.79),height,plank ? .14 : scale*(.35+rnd()*.6)));
    mat.setPosition(x, debris.groundY(x,z) + height*.48 + rnd()*.21*scale, z);
    const k = mesh.userData.cursor++ % capacity;
    mesh.setMatrixAt(k, mat);
    tint.setHex(plank ? 0x55382b : fall.i%3 ? p.col : 0x99492c);
    mesh.setColorAt(k, tint.multiplyScalar(.24+rnd()*.72));
    mesh.count = Math.min(mesh.count+1, capacity);
    fall.i++;
  }
  mesh.boundingSphere = model._sphere;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  if (fall.i === fall.size) model._fall = null;
}
