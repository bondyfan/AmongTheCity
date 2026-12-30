import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { glazing } from '../../../driver-pose/glazing.js';

// From the street a stock pane shows a shaded seat proxy. Here the officer
// needs to light the actual back bench. Open only the near rear pane of
// this mission's temporary trunk shell, preserving the surrounding gaskets.
function aperture(source,poly,door) {
  const p=source.attributes.position;
  const boundaries=[q=>q.x-.43];
  const z=poly.map(v=>v[0]), y=poly.map(v=>v[1]);
  const lo=Math.min(...z),hi=Math.max(...z),bottom=Math.min(...y),top=Math.max(...y);
  // The BMW outline runs along the sill, then back over the cant rail.
  for (let i=0;i<poly.length;i++) {
    const [a,b]=poly[i], [c,d]=poly[(i+1)%poly.length];
    boundaries.push(q=>(q.y-b)*(c-a)-(q.z-a)*(d-b));
  }
  // The door's normal fragment discard is absent in the projector depth
  // pass. Separate its actual triangles so the beam crosses the opening
  // and the swung leaf casts only its own shadow, not a second car's.
  const {A:[front,back,low,high],B:[belt,base,height,rake],C:[side,width]}=door.hole;
  const leafPlanes=[q=>q.x*side-width,q=>q.y-low,q=>high-q.y,q=>q.z-front,q=>back-q.z,
    q=>Math.max(belt-q.y,q.z-base-(q.y-height)*rake)];
  const ix=source.index.array, indices=[], cuts=[], leaf=[];
  const vertex=i=>({i,x:p.getX(i),y:p.getY(i),z:p.getZ(i)});
  for (let k=0;k<ix.length;k+=3) {
    const a=ix[k], b=ix[k+1], c=ix[k+2];
    const left=Math.min(p.getX(a),p.getX(b),p.getX(c))<=-width;
    if ((!left && Math.max(p.getX(a),p.getX(b),p.getX(c))<.43) ||
        Math.max(p.getZ(a),p.getZ(b),p.getZ(c))<(left?front:lo) ||
        Math.min(p.getZ(a),p.getZ(b),p.getZ(c))>(left?back:hi) ||
        Math.max(p.getY(a),p.getY(b),p.getY(c))<(left?low:bottom) ||
        Math.min(p.getY(a),p.getY(b),p.getY(c))>(left?high:top)) {
      indices.push(a,b,c);
      continue;
    }
    let remaining=[vertex(a),vertex(b),vertex(c)];
    for (const plane of left?leafPlanes:boundaries) {
      const keep=[],clip=[];
      let prev=remaining.at(-1), u=plane(prev);
      for (const q of remaining) {
        const v=plane(q);
        if ((u<0)!==(v<0)) {
          const t=u/(u-v);
          const seam={i:p.count+cuts.length,x:prev.x+(q.x-prev.x)*t,
            y:prev.y+(q.y-prev.y)*t,z:prev.z+(q.z-prev.z)*t};
          cuts.push([prev.i,q.i,t]);
          keep.push(seam); clip.push(seam);
        }
        (v<0?keep:clip).push(q);
        prev=q; u=v;
      }
      for (let i=2;i<keep.length;i++) indices.push(keep[0].i,keep[i-1].i,keep[i].i);
      remaining=clip;
      if (clip.length<3) break;
    }
    if (left) for (let i=2;i<remaining.length;i++) leaf.push(remaining[0].i,remaining[i-1].i,remaining[i].i);
  }
  const g=new BufferGeometry(), panel=new BufferGeometry();
  for (const [name,attr] of Object.entries(source.attributes)) {
    const n=attr.itemSize, values=new attr.array.constructor((p.count+cuts.length)*n);
    values.set(attr.array);
    let k=attr.array.length;
    for (const [a,b,t] of cuts) {
      for (let j=0;j<n;j++) values[k++]=values[a*n+j]*(1-t)+values[b*n+j]*t;
    }
    g.setAttribute(name,new BufferAttribute(values,n,attr.normalized));
    panel.setAttribute(name,g.attributes[name]);
  }
  g.setIndex(indices);
  panel.setIndex(leaf);
  return {opened:g,panel};
}

export function rearWindow(car) {
  const shell=car.mesh.getObjectByName('trunk-shell');
  const body=car.mesh.userData.carState?.body?.geometry;
  const pane=body?.userData.panes?.find(p=>p.view==='side' && p.poly[0][0]>.35);
  if (!shell || !pane || !car._door) return;
  const {start,end}=pane;
  const {position,normal,cpbr}=body.attributes;
  const ix=body.index.array, indices=[];
  for (let i=0;i<ix.length;i+=3) {
    const a=ix[i];
    if (a>=start && a<end && position.getX(a)>0 && cpbr.getZ(a)>.01)
      indices.push(a-start,ix[i+1]-start,ix[i+2]-start);
  }
  const original=shell.geometry;
  const {spec,leaf}=car._door;
  const closed=leaf.geometry;
  const {opened,panel}=aperture(original,pane.poly,spec);
  const film=new BufferGeometry();
  for (const [name,attr] of Object.entries({position,normal})) {
    film.setAttribute(name,new BufferAttribute(attr.array.slice(3*start,3*end),3));
  }
  film.setIndex(indices);
  const glass=new Mesh(film,glazing);
  glass.name='M6 · zadní sklo';
  glass.renderOrder=7;
  shell.geometry=opened;
  leaf.geometry=panel;
  shell.add(glass);
  return ()=>{
    if (shell.geometry!==opened) return;
    shell.geometry=original;
    leaf.geometry=closed;
    glass.removeFromParent();
    opened.dispose();
    panel.dispose();
    film.dispose();
  };
}
