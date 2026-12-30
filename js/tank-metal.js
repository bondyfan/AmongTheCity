import { Float32BufferAttribute, Vector3 } from 'three';
import { parts } from './police-gear-parts.js';

// Components share the packed car finish. Use subdued paint and let the
// exposed steel, rubber, optics and lamp lenses respond independently.
export const paint=0x717455, shade=0x51573e, lip=0x85836a, deep=0x383c30;
export const tyre=0x272825, seam=0x161813, iron=0x464840, steel=0x707064;
export const nickel=0x999582, cloth=0x6a624d, lens=0x25505d, gleam=0x61929d;
export const head=0xe6e1d1, tail=0x852421, stop=0x641917, amber=0x995720;
export const sides=[-1,1];
const finishes=new Map([
  [paint,[.81,.18,.23]], [shade,[.84,.17,.19]], [lip,[.73,.27,.25]], [deep,[.87,.14,.15]],
  [seam,[.92,.02,.055]], [tyre,[.91,.015,.083]], [cloth,[.94,.015,.08]],
  [iron,[.62,.49,.42]], [steel,[.51,.64,.53]], [nickel,[.39,.68,.67]],
  [lens,[.12,.51,1.32]], [gleam,[.18,.32,1.15]],
  [head,[.18,.16,.99,1,0,1]], [tail,[.21,.11,.73,0,1,1]],
  [stop,[.2,.12,.66,0,2,0]], [amber,[.25,.12,.63]],
]);

export function armourParts(section) {
  const pbr=[], fx=[], bands=[];
  const a=parts((color,count)=>{
    const [rough,metal,reflection,lights=0,signal=0,night=0]=finishes.get(color) ?? [.82,.03,.13];
    for(let i=0;i<count;i++){
      pbr.push(rough,metal,reflection,0);
      fx.push(0,lights,signal,night);
    }
  });
  // Each face owns four vertices. Blend the two normals at a shared
  // meridian, never across a profile step, cap or machined lip.
  a.band=n=>bands.push([pbr.length/4,n]);
  const build=a.geometry;
  a.geometry=()=>{
    const g=build();
    const normal=g.attributes.normal, left=new Vector3(), right=new Vector3();
    for(const [first,n] of bands){
      for(let j=0;j<n;j++){
        const k=first+j*4, prev=first+((j+n-1)%n)*4;
        left.fromBufferAttribute(normal,prev+1);
        right.fromBufferAttribute(normal,k).add(left).normalize();
        for(const i of [k,k+3,prev+1,prev+2]) normal.setXYZ(i,right.x,right.y,right.z);
      }
    }
    g.setAttribute('cpbr',new Float32BufferAttribute(pbr,4));
    g.setAttribute('cfx',new Float32BufferAttribute(fx,4));
    g.userData.tankPart=section;
    return g;
  };
  return a;
}

// The perimeter runs from the front left corner towards +X, then +Z.
// Chamfers may differ front to rear. Stack rings to form the sloped armour.
export function rim(y,w,front,rear,cut,backCut=cut,x=0) {
  const l=x-w,r=x+w;
  return [[l+cut,y,front],[r-cut,y,front],[r,y,front+cut],[r,y,rear-backCut],
    [r-backCut,y,rear],[l+backCut,y,rear],[l,y,rear-backCut],[l,y,front+cut]];
}

export function loft(a,rows,mirror=1) {
  let prev;
  for(const [color,points] of rows){
    const row=mirror<0 ? points.slice().reverse() : points;
    if(!prev) a.face(color,row);
    else for(let i=0;i<row.length;i++){
      const j=(i+1)%row.length;
      a.face(color,[prev[i],row[i],row[j],prev[j]]);
    }
    prev=row;
  }
  a.face(rows.at(-1)[0],prev.slice().reverse());
}

// Revolve a cross section, keeping the facets inside the profile hollow.
// The basis mapping must satisfy U cross V = direction of the spindle.
export function lathe(a,at,profile,n=16,cap=true) {
  let prev;
  for(const [color,along,r,offset=0] of profile){
    const ring=Array.from({length:n},(_,i)=>{
      const t=2*Math.PI*i/n;
      return at(along,r*Math.cos(t),offset+r*Math.sin(t));
    });
    if(!prev) {
      if(cap) a.face(color,ring.slice().reverse());
    } else {
      if(n>=9) a.band(n);
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        a.face(color,[prev[i],prev[j],ring[j],ring[i]]);
      }
    }
    prev=ring;
  }
  if(cap) a.face(profile.at(-1)[0],prev);
}

export const vertical=(x,y,z)=>(t,u,v)=>[x+u,y+t,z-v];
export const forward=(x,y,z)=>(t,u,v)=>[x+u,y-v,z-t];
export const lateral=(s,x,y,z)=>(t,u,v)=>[s*(x+t),y+v,z-s*u];

export function disc(a,color,at,t,r,n=10){
  a.face(color,Array.from({length:n},(_,i)=>{
    const b=2*Math.PI*i/n;
    return at(t,r*Math.cos(b),r*Math.sin(b));
  }));
}

// Straight lengths of grab rail, wire basket or towing cable.
export function rail(a,color,p,q,r,n=6){
  const [x,y,z]=q.map((v,i)=>v-p[i]);
  const d=Math.hypot(x,y,z), w=Math.hypot(x,z);
  const u=w ? z/w : 1, v=w ? -x/w : 0;
  const at=(t,b,c)=>[p[0]+x*t+u*b+y*v*c/d,p[1]+y*t+w*c/d,p[2]+z*t+v*b-y*u*c/d];
  lathe(a,at,[[color,0,r],[color,1,r]],n,false);
}

// The same stencilled 213 appears on the turret and rear panel.
export function serial(a,panel,w,h){
  const mark=0xc6c5a7;
  const strokes=[
    [[0,6,4,7],[3,3,4,6],[0,3,3,4],[0,0,1,3],[1,0,4,1]],
    [[2,0,3,7],[1,5,2,6],[1,0,4,1]],
    [[0,6,4,7],[3,0,4,6],[1,3,3,4],[0,0,3,1]],
  ];
  for(const [i,digit] of strokes.entries()){
    const at=(x,y)=>panel((x-2+(i-1)*5.35)*w,(y-3.5)*h);
    for(const [x,y,r,t] of digit) a.face(mark,[at(x,y),at(r,y),at(r,t),at(x,t)]);
  }
}
