import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, DoubleSide } from 'three';
export { glazing } from '../glass-fragments.js';

// The merged hull has paint and a black surround immediately under each
// pane. Store horizontal spans of the draped glass in its own projection
// so the fragment pass can open all three layers without editing collision
// geometry. Opposite windows share a projection, but can break separately.
const windows = new WeakMap();
const openWindows = new WeakMap();
const steps = 32;
const axes = { top:[0,2,1], side:[2,1,0], front:[0,1,2], rear:[0,1,2] };

function aperture(data, pane, p, start) {
  const { view, stride, rows } = pane;
  const [u,v,w] = axes[view];
  const end = start + stride*rows.length;
  let lo=Infinity, hi=-Infinity, near=Infinity, far=-Infinity;
  for (let i=start; i<end; i++) {
    lo=Math.min(lo,p.getComponent(i,v));
    hi=Math.max(hi,p.getComponent(i,v));
    near=Math.min(near,p.getComponent(i,w));
    far=Math.max(far,p.getComponent(i,w));
  }
  if (!(hi>lo)) return;
  data.push(view==='top' ? 0 : view==='side' ? 1 : 2, lo, steps/(hi-lo), hi,
    near-.032, far+.032, 0, 0);
  // Follow the entire boundary. The first and last rows can be curved
  // too, especially at the bottom of a windscreen or after a collision.
  const contour=[];
  for (let i=start;i<start+stride;i++) contour.push(i);
  for (let i=start+2*stride-1;i<end;i+=stride) contour.push(i);
  for (let i=end-2;i>=end-stride;i--) contour.push(i);
  for (let i=end-2*stride;i>=start;i-=stride) contour.push(i);
  for (let j=0; j<=steps; j++) {
    const at = j===steps ? hi : lo+(hi-lo)*j/steps;
    let left=Infinity, right=-Infinity;
    for (let k=1; k<contour.length; k++) {
      const i=contour[k-1], h=contour[k];
      const a=p.getComponent(i,v), b=p.getComponent(h,v);
      if (at<Math.min(a,b) || at>Math.max(a,b)) continue;
      const x=p.getComponent(i,u);
      const edge=x+(p.getComponent(h,u)-x)*(at-a)/(b-a || 1);
      left=Math.min(left,edge);
      right=Math.max(right,edge);
    }
    if (!Number.isFinite(left)) {
      const first = j<steps/2 ? start : end-stride;
      left=p.getComponent(first,u);
      right=p.getComponent(first+stride-1,u);
    }
    data.push(left,right);
  }
  while (data.length%16) data.push(0);
}

export function glassFor(g,spec,openings=null) {
  const { position:p, normal:n, cpbr } = g.attributes;
  const cache = openings ? openWindows : windows;
  const cached = cache.get(g);
  if (cached && cached.version === p.version && cached.finish === cpbr.version) return cached;
  const spans=[], vertices=[], normals=[], indices=[], sides=[];
  const paneIndex=new Int32Array(p.count).fill(-1);
  let count=0;
  // The door leaves carry their own glass while open. Cut the full
  // rectangular opening through the merged hull using the same span format.
  if (openings) for (const {a,b,top} of openings) {
    spans.push(1,.46,steps/(top-.46),top,.99,1.42,0,0);
    for (let i=0;i<=steps;i++) spans.push(a,b);
    while (spans.length%16) spans.push(0);
    count++;
  }
  for (const pane of g.userData.panes) {
    const { start, end, rows, stride, view } = pane;
    if (!rows || !stride || end<=start) continue;
    // Keep cargo bays, unmodelled saloons and overhead shades opaque.
    const opaque=view==='rear' || (!spec.g && view==='side' && p.getZ(start)>spec.seatZ+.65)
      || (view==='top' && p.getY(start)>spec.roofY-.12 && p.getZ(start)<spec.seatZ+.5);
    const size=stride*rows.length;
    for (let first=start; first+size<=end; first+=size) {
      if (openings && view==='side' && p.getX(first)>0 &&
          openings.some(({a,b})=>p.getZ(first)>a && p.getZ(first)<b)) continue;
      const broken=cpbr.getZ(first)<.01;
      if (opaque && !broken && !pane.saloon) continue;
      const prev=spans.length;
      aperture(spans,pane,p,first);
      if (spans.length===prev) continue;
      count++;
      // The jagged edge lives on the damaged hull in both cabin modes.
      // Leave its aperture open and never composite a second intact film.
      if (broken) continue;
      if (view==='side') sides.push({pane,side:Math.sign(p.getX(first)),base:vertices.length/3});
      for (let i=first; i<first+size; i++) {
        paneIndex[i]=vertices.length/3;
        vertices.push(p.getX(i),p.getY(i),p.getZ(i));
        normals.push(n.getX(i),n.getY(i),n.getZ(i));
      }
    }
  }
  const ix=g.index.array;
  for (let k=0;k<ix.length;k+=3) {
    const i=paneIndex[ix[k]];
    if (i>=0 && paneIndex[ix[k+1]]>=0 && paneIndex[ix[k+2]]>=0)
      indices.push(i,paneIndex[ix[k+1]],paneIndex[ix[k+2]]);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  const record={ version:p.version, finish:cpbr.version, geo, count, sides, spans:new Float32Array(spans) };
  cached?.geo.dispose();
  cache.set(g,record);
  return record;
}

// The thin polished edge makes the moving cut legible even when the
// street behind the glass and its reflection have nearly the same colour.
let rim;
function rollingPane(entry,glass,patch) {
  rim ??= new MeshStandardMaterial({color:0x9bbdc1,roughness:.16,side:DoubleSide,transparent:true,opacity:.58});
  const n=patch.pane.stride;
  const g=new BufferGeometry(), ix=[];
  g.setAttribute('position',new Float32BufferAttribute(new Float32Array(6*n),3));
  for (let k=0;k<2*n-2;k+=2) ix.push(k,k+1,k+3,k,k+3,k+2);
  g.setIndex(ix);
  const lip=new Mesh(g,rim);
  lip.frustumCulled=false;
  entry.glass.add(lip);
  lip.matrixWorld.copy(entry.glass.matrixWorld);
  const geo=glass.geo.clone();
  return {patch,geo,lip,dispose() {
    lip.removeFromParent();
    g.dispose();
    geo.dispose();
  }};
}

// The hull and the stock glass are shared by all cars of this model.
// Roll only this car's pane down, clipping its grid at the moving top
// edge. Rows above the cut coincide, including the very last one at rest.
export function driverGlass(entry,g,glass) {
  const {check}=entry;
  const pane=check?.open && g.userData.panes[check.pane];
  const patch=pane && glass.sides.find(p=>p.pane===pane && p.side===check.side);
  if (entry.slide && (!patch || entry.slide.patch!==patch)) {
    entry.slide.dispose();
    entry.slide=null;
  }
  if (!patch) return glass.geo;
  const slide=entry.slide ??= rollingPane(entry,glass,patch);
  if (slide.open===check.open) return slide.geo;
  slide.open=check.open;
  const {stride,rows}=pane, edge=1-check.open;
  const src=glass.geo.attributes.position, dst=slide.geo.attributes.position;
  let j=0;
  while (j+1<rows.length-1 && rows[j+1]<edge) j++;
  const f=(edge-rows[j])/(rows[j+1]-rows[j]);
  const start=patch.base+j*stride;
  dst.array.set(src.array.subarray(3*patch.base,3*(start+stride)),3*patch.base);
  for (let i=start+stride;i<patch.base+rows.length*stride;i++) {
    const k=start+(i-start)%stride;
    for (let a=0;a<3;a++) {
      const v=src.array[k*3+a];
      dst.array[i*3+a]=v+(src.array[(k+stride)*3+a]-v)*f;
    }
  }
  dst.needsUpdate=true;
  slide.lip.visible=check.open<1;
  if (slide.lip.visible) {
    const g=slide.lip.geometry, p=g.attributes.position;
    for (let i=0;i<stride;i++) {
      const k=start+stride+i;
      const x=dst.getX(k)+patch.side*.002, y=dst.getY(k), z=dst.getZ(k);
      p.setXYZ(i*2,x,y-.004,z);
      p.setXYZ(i*2+1,x,y+.001,z);
    }
    p.needsUpdate=true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }
  return slide.geo;
}
