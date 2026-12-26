import { pragueBays, pragueCourses } from './prague-fronts.js';
import { streetEdges } from './czech-fronts.js';
import { polygonArea } from './geo.js';
import { rowFor } from './typology.js';
import { linRGB } from './roofs.js';

const paints=new Map();
function shade(c) {
  let color=paints.get(c);
  if(!color) paints.set(c,color=linRGB(c));
  return color;
}
function entrances(list,entry,edge) {
  if(entry?.i!==edge) return [];
  return list?.length>1 ? [...list].sort((a,b)=>a.t-b.t) : [entry];
}
function eligible(profile,role,street) {
  return profile.kind==='tower' || (role<3 && (street || profile.kind==='slab' && role===2));
}

// A lower neighbour shares only the first storeys of a water tower.
// In particular the Old Town tower has no unshared long edges at all.
function visibleRole(rows,i,role,height) {
  if(rows.prague.kind==='tower' && role===5 && (rows.party?.[i]??0)<height)return 0;
  return role;
}

// Fold a few broad features into the ordinary worker mesh. No per-house
// draw, new material, transparent decal or extra mesh in the shell ring.
export function pragueFar(sink,f,P) {
  const {rows,ent,roles,storeys,sH}=P, style=rows.prague;
  const front=streetEdges({_cz:f._cz,_sq:f._sq,entrance:ent,ring:f.o,typ:rows.typ},rows);
  const sign=polygonArea(f.o)>0?1:-1;
  for(let i=0;i<f.o.length;i++){
    const role=roles[i];
    if(!eligible(style,role,front?.has(i)))continue;
    const a=f.o[i],b=f.o[(i+1)%f.o.length];
    const dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);
    if(L<3.6 || L>110)continue;
    const ux=dx/L, uz=dz/L, nx=uz*sign, nz=-ux*sign;
    const doors=entrances(P.entries,ent,i);
    let base=P.y0;
    const panel=(u,y,w,h,d,c)=>{
      const x=a[0]+u*ux+nx*d, z=a[1]+u*uz+nz*d;
      const X=x-ux*w/2, Z=z-uz*w/2, U=x+ux*w/2, V=z+uz*w/2;
      const lo=base+y-h/2, hi=base+y+h/2;
      const [r,g,b]=shade(c);
      sink.triFacing(X,lo,Z,U,lo,V,U,hi,V,nx,0,nz,r,g,b);
      sink.triFacing(X,lo,Z,U,hi,V,X,hi,Z,nx,0,nz,r,g,b);
    };
    for(let j=0;j<storeys;j++){
      if(j>1 && j!==storeys-1 && style.kind!=='tower' && style.kind!=='modern' &&
         !(style.kind==='slab' && (role===2 || doors.length)))continue;
      base=P.y0+j*sH;
      pragueCourses(style,L,sH,storeys,j,visibleRole(rows,i,role,j*sH),doors,panel);
    }
  }
}

export function pragueNear(plan,edge,role,fi,street,n,anchors,sign) {
  const {rows,ring,sH,storeys}=plan, style=rows.prague;
  if(!eligible(style,role,street))return;
  const a=ring[edge],b=ring[(edge+1)%ring.length];
  const dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);
  if(L<3.6 || L>110)return;
  const ux=dx/L,uz=dz/L,yaw=Math.atan2(-uz,ux);
  const doors=entrances(plan.block?.entrances,plan.entrance,edge);
  const base=plan.y0+fi*sH;
  role=visibleRole(rows,edge,role,fi*sH);
  let left=36;
  const put=(u,y,w,h,d,col)=>{
    if(left<=0 || w<.02 || h<.02 || y+h/2>sH+.001)return;
    const host=anchors[Math.min(n-1,Math.floor(u*n/L))];
    if(!host)return;
    const out=d*.49;
    (host.dress??=[]).push({x:a[0]+u*ux+sign*uz*out,y:base+y,z:a[1]+u*uz-sign*ux*out,
      hx:w*.5,hy:h*.5,hz:d*.5,yaw,col,k:1,kind:'ext',pin:true});
    left--;
  };
  // Split long pieces between supports so a single damaged panel never
  // removes a moulding from an entire block.
  pragueCourses(style,L,sH,storeys,fi,role,doors,(u,y,w,h,d,c)=>{
    const count=Math.ceil(w/5.5),span=w/count;
    for(let k=0;k<count;k++)put(u-w/2+(k+.5)*span,y,span-.005,h,d,c);
  });
  pragueBays(style,L,sH,storeys,fi,role,rowFor(rows,fi,storeys,role),rows,doors,n,put);
}
