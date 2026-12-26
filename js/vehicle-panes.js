import { BufferAttribute, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { fracture } from './window-damage.js';
import { fragments } from './glass-fragments.js';
import { projector } from './pane-projection.js';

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

// A pane can be restored repeatedly by streaming or the network. The
// vehicle mesh owns the pieces, independently of the temporary crack decals.
const rims=new WeakMap();
function release(marks) {
  for(const m of marks??[]) {
    m.removeFromParent();
    m.geometry.dispose();
  }
}

export function clearVehicleCracks(car) {
  for(const marks of car.glassMarks?.values()??[]) release(marks);
  for(const marks of rims.get(car.mesh)?.values()??[]) release(marks);
  rims.delete(car.mesh);
  car.glassMarks=null;
}

// Project the existing star of cracks along the impact normal. In particular
// a shot close to a pillar must never draw white lines across the paint.
function crack(grid,hit,second) {
  const mark=fracture(second ? [[0,0],[.008,.003]] : [[0,0]],.31,.31);
  const origin=new Vector3(...hit.p), normal=new Vector3(...hit.n).normalize();
  const inv=new Quaternion().setFromUnitVectors(normal,new Vector3(0,0,1));
  const v=new Vector3();
  const draw=projector(grid,i=>{
    v.fromBufferAttribute(grid.position,i).sub(origin).applyQuaternion(inv);
    return [v.x,v.y];
  });
  const p=mark.geometry.attributes.position, out={pos:[],indices:[]};
  const point=i=>[p.getX(i)*.48,p.getY(i)*.48];
  for(let i=0;i<p.count;i+=3) draw([point(i),point(i+1),point(i+2)],out);
  mark.geometry.setAttribute('position',new Float32BufferAttribute(out.pos,3));
  mark.geometry.setIndex(out.indices);
  mark.raycast=()=>{};
  return mark;
}

function attachDamage(car,pane,source,parent=source,hit) {
  const {start,end,view,stride,rows,poly}=source.geometry.userData.panes[pane.i];
  if(!stride || !rows?.length) return;
  const patch=stride*rows.length;
  let first=start;
  const {position:p}=source.geometry.attributes;
  if(view==='side') while(first+patch<=end && Math.sign(p.getX(first))!==pane.sign) first+=patch;
  if(first+patch>end) return;
  const x=poly.map(q=>q[0]), y=poly.map(q=>q[1]);
  const width=Math.max(...x)-Math.min(...x), height=Math.max(...y)-Math.min(...y);
  if(!(width>0 && height>0)) return;
  const seed=pane.key+'/'+pane.hits[0].p.map(t=>Math.round(t*100)).join('/');
  function make() {
    const {position,normal}=source.geometry.attributes;
    const grid={first,rows,stride,poly,position,normal};
    return hit ? crack(grid,hit,pane.hits.length===2) : fragments(width,height,seed,grid);
  }
  const mesh=make();
  if(car.proxy) mesh.userData.ghostCrack=true;
  let pos=p, version=p.version;
  const middle=(Math.min(...x)+Math.max(...x))*.5;
  mesh.onBeforeRender=()=>{
    const current=source.geometry.attributes.position;
    if(current!==pos || current.version!==version) {
      mesh.geometry.dispose();
      mesh.geometry=make().geometry;
      pos=current;
      version=current.version;
    }
    // The moving leaf is a second draw of the cropped body on a hinge.
    const state=car.mesh.userData.carState;
    const door=state?.door;
    if(view==='side' && door && door.C[0]===pane.sign && middle>door.A[0] && middle<door.A[1])
      mesh.matrixWorld.copy(state.leaf.matrixWorld);
    else mesh.matrixWorld.copy(parent.matrixWorld);
  };
  parent.add(mesh);
  return mesh;
}

// The glass triangles are also the screen the body shader draws the cabin
// on. Keep that screen and flag just this opening (zero environment gain).
// The two sides of a mirrored patch share a range but never a triangle.
function openWindow(car,part,pane,own) {
  const {start,end,view,stride,rows}=part.geometry.userData.panes[pane.i];
  const {position,cpbr,duv}=own(car,part).attributes;
  // The pane has no decal. Its unused UVs can follow the tapered frame,
  // even where the glass is curved or a collision has bent the body.
  for(let i=start;i<end;i++) {
    if(view==='side' && Math.sign(position.getX(i))!==pane.sign) continue;
    cpbr.setXYZ(i,1,0,0);
    const col=(i-start)%stride, row=Math.floor((i-start)/stride)%rows.length;
    duv.setXY(i,col/(stride-1),rows[row]);
  }
  cpbr.needsUpdate=true;
  duv.needsUpdate=true;
}

export function displayPane(car,pane,own) {
  const {lod,carState:state}=car.mesh.userData;
  const m=lod.near.children.find(m=>m.geometry?.userData.panes);
  const info=m?.geometry.userData.panes[pane.i];
  if(!info) return;
  const marks=car.glassMarks??=new Map();
  release(marks.get(pane.key));
  marks.delete(pane.key);
  const edges=rims.get(car.mesh)??new Map();
  release(edges.get(pane.key));
  edges.delete(pane.key);
  // Cab-over vehicles merge the distant side band into a single strip.
  const far=state?.far.geometry.userData.panes?.[pane.i] ? state.far : m;
  const both=hit=>[attachDamage(car,pane,m,m,hit),
    attachDamage(car,pane,far,state?.far??lod.far,hit)].filter(Boolean);
  if(pane.hits.length===3) {
    if(state?.body.material.userData.glassU?.uCabC.value.w && far!==m) {
      openWindow(car,state.body,pane,own);
      openWindow(car,state.far,pane,own);
    } else {
      for(const group of [lod.near,lod.far]) for(const part of group.children) {
        if(part.geometry?.index && !part.userData.shotPart?.match(/head|tail|brake/)) cut(own(car,part),info,pane.sign);
      }
    }
    edges.set(pane.key,both());
    rims.set(car.mesh,edges);
    return;
  }
  marks.set(pane.key,pane.hits.flatMap(both));
}
