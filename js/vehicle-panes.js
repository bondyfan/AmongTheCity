import { BufferAttribute, Vector3 } from 'three';
import { fracture } from './window-damage.js';

// Work in the projection used by cardetail, restricted to this side.
const axes={side:[2,1,0], top:[0,2,1], front:[0,1,2], rear:[0,1,2]};

export function carPane(car,point,anchor,index) {
  const near=car.mesh.userData.lod.near.children.find(m=>m.geometry?.userData.panes);
  if(!near) return;
  const panes=near.geometry.userData.panes;
  const xyz=point.toArray();
  for(let i=0;i<panes.length;i++) {
    const {view,poly}=panes[i];
    const [u,v,w]=axes[view];
    const sign=Math.sign(xyz[w]);
    const range=anchor.geometry.userData.panes?.[i];
    if(range) {
      if(index<range.start || index>=range.end) continue;
    } else {
      if(view==='front' && sign>0 || view==='rear' && sign<0 ||
        view==='side' && Math.abs(point.x)<.45 || view==='top' && point.y<.78) continue;
      let inside=false;
      for(let j=0,k=poly.length-1;j<poly.length;k=j++) {
        const [a,b]=poly[j],[c,d]=poly[k];
        if((b>xyz[v])!==(d>xyz[v]) && xyz[u]<(c-a)*(xyz[v]-b)/(d-b)+a) inside=!inside;
      }
      if(!inside) continue;
    }
    return {i,sign,key:i+'/'+sign};
  }
}

// For shells without a simulated cabin, cut the paint and surround too.
// Convex polygon subtraction. Keep the outside of each half-plane, then
// clip the remainder by the next. New rim vertices interpolate all the
// original attributes. Existing lamp and wheel index ranges stay valid.
function cut(g,{view,poly},sign) {
  if(!g.index) return;
  const [u,v,w]=axes[view], p=g.attributes.position;
  const planes=[q=>q[w]*sign-(view==='top'?.68:view==='side'?.38:.5)];
  const area=poly.reduce((sum,[x,y],i)=>{
    const [a,b]=poly[(i+1)%poly.length];
    return sum+x*b-y*a;
  },0);
  poly.forEach(([a,b],i)=>{
    const [x,y]=poly[(i+1)%poly.length];
    const dx=x-a,dy=y-b, s=Math.sign(area)/(Math.hypot(dx,dy)||1);
    planes.push(q=>((q[v]-b)*dx-(q[u]-a)*dy)*s+.002);
  });
  const result=[], added=[], ix=g.index.array;
  const coord=i=>i<p.count ? [p.getX(i),p.getY(i),p.getZ(i)] : added[i-p.count].q;
  function split(i,j,t) {
    const a=coord(i),b=coord(j);
    const q=a.map((x,k)=>x+(b[k]-x)*t);
    added.push({i,j,t,q});
    return p.count+added.length-1;
  }
  for(let k=0;k<ix.length;k+=3) {
    const tri=[ix[k],ix[k+1],ix[k+2]];
    const a=coord(tri[0]),b=coord(tri[1]),c=coord(tri[2]);
    if(planes.some(f=>f(a)<0 && f(b)<0 && f(c)<0)) {
      result.push(...tri);
      continue;
    }
    let rest=tri;
    for(const f of planes) {
      const inside=[],outside=[];
      let i=rest[rest.length-1],s=f(coord(i));
      for(const j of rest) {
        const t=f(coord(j));
        if((s>=0)!==(t>=0)) {
          const e=split(i,j,s/(s-t));
          inside.push(e); outside.push(e);
        }
        (t>=0?inside:outside).push(j);
        i=j; s=t;
      }
      for(let j=2;j<outside.length;j++) result.push(outside[0],outside[j-1],outside[j]);
      rest=inside;
      if(!rest.length) break;
    }
  }
  g.dispose();
  for(const [name,attr] of Object.entries(g.attributes)) {
    const n=attr.itemSize, data=new attr.array.constructor((p.count+added.length)*n);
    data.set(attr.array);
    let at=attr.array.length;
    for(const {i,j,t} of added)
      for(let a=0;a<n;a++) data[at++]=data[i*n+a]*(1-t)+data[j*n+a]*t;
    g.setAttribute(name,new BufferAttribute(data,n,attr.normalized));
  }
  g.setIndex(result);
}

export function clearVehicleCracks(car) {
  for(const marks of car.glassMarks?.values()??[]) for(const m of marks) {
    m.removeFromParent();
    m.geometry.dispose();
  }
  car.glassMarks=null;
}

// The glass triangles are also the screen the body shader draws the cabin
// on. Keep that screen and flag just this opening (zero environment gain).
// The two sides of a mirrored patch share a range but never a triangle.
function openWindow(car,part,pane,own) {
  const {start,end,view,stride}=part.geometry.userData.panes[pane.i];
  const {position,cpbr,duv}=own(car,part).attributes;
  // The pane has no decal. Its unused UVs can follow the tapered frame,
  // even where the glass is curved or a collision has bent the body.
  const rows=(end-start)/stride/(view==='side' ? 2 : 1);
  for(let i=start;i<end;i++) {
    if(view==='side' && Math.sign(position.getX(i))!==pane.sign) continue;
    cpbr.setXYZ(i,1,0,0);
    const col=(i-start)%stride, row=Math.floor((i-start)/stride)%rows;
    duv.setXY(i,col/(stride-1),row/(rows-1));
  }
  cpbr.needsUpdate=true;
  duv.needsUpdate=true;
}

export function displayPane(car,pane,own) {
  const {lod}=car.mesh.userData;
  const m=lod.near.children.find(m=>m.geometry?.userData.panes);
  const info=m?.geometry.userData.panes[pane.i];
  if(!info) return;
  const marks=car.glassMarks??=new Map();
  for(const mark of marks.get(pane.key)??[]) {
    mark.removeFromParent();
    mark.geometry.dispose();
  }
  marks.delete(pane.key);
  if(pane.hits.length===3) {
    const state=car.mesh.userData.carState;
    if(state?.body.material.userData.glassU?.uCabC.value.w && state.far.geometry.userData.panes?.[pane.i]) {
      openWindow(car,state.body,pane,own);
      openWindow(car,state.far,pane,own);
      return;
    }
    for(const group of [lod.near,lod.far]) for(const part of group.children) {
      if(part.geometry?.index && !part.userData.shotPart?.match(/head|tail|brake/)) cut(own(car,part),info,pane.sign);
    }
    return;
  }
  const list=[];
  for(const {p,n} of pane.hits) {
    const mark=fracture(pane.hits.length===1 ? [[0,0]] : [[0,0],[.008,.003]],.31,.31);
    const normal=new Vector3(...n);
    if (car.proxy) mark.userData.ghostCrack=true;
    mark.position.set(...p).addScaledVector(normal,.006);
    mark.quaternion.setFromUnitVectors(new Vector3(0,0,1),normal);
    mark.scale.setScalar(.48);
    m.add(mark);
    list.push(mark);
  }
  marks.set(pane.key,list);
}
