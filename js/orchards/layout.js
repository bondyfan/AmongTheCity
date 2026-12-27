import { TREE_TAXA } from '../tiledata.js';

// A row and its trees are indexed in the coordinate system of the *whole*
// orchard. Moving across either grid edge never restarts its spacing or age.
export function hash(seed,i,j=0) {
  let n=seed ^ Math.imul(i,0x9e3779b1) ^ Math.imul(j,0x85ebca77);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
const sample=(seed,k)=>hash(seed,k)/4294967296;

// Even-odd fill handles disjoint parts, holes and nested islands. Avoid a
// sqrt per edge when testing the headland along the boundary.
export function inside(rings,x,z,gap=0) {
  let hit=false;
  const margin=Math.abs(gap);
  for(const ring of rings) {
    let a=ring[ring.length-1];
    for(const b of ring) {
      const dx=b[0]-a[0], dz=b[1]-a[1], u=x-a[0], v=z-a[1];
      if((a[1]>z)!==(b[1]>z) && u<dx*v/dz)hit=!hit;
      if(margin && u>=Math.min(0,dx)-margin && u<=Math.max(0,dx)+margin &&
          v>=Math.min(0,dz)-margin && v<=Math.max(0,dz)+margin) {
        const f=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz||1)));
        if((u-f*dx)**2+(v-f*dz)**2<gap*gap)return gap<0;
      }
      a=b;
    }
  }
  return hit;
}

export function site(plan,row,i) {
  const {seed,old,x,z,c,s,along,across}=plan;
  const id=hash(seed,row,i);
  // A small common bend along an older row, plus individual displacements.
  const a=i*along+(sample(id,1)-.5)*(old ? .51:.075)*along;
  const b=row*across+(sample(id,2)-.5)*(old ? .44:.044)*across+
    (old?Math.sin(i*.47+row)*.92:0);
  return {x:x+c*a-s*b,z:z+s*a+c*b,id};
}

// Keep these indices stable in the survey and the chunk's crown metadata.
export const FRUITS=['apple','pear','cherry','plum','apricot','peach','walnut','chestnut'];
const heights=[4.1,4.7,5.2,4.45,4.3,3.8,6.65,7.2];
const widths=[.405,.304,.414,.36,.405,.41,.437,.46];
const taxa=['malus','pyrus','prunus','prunus','prunus','prunus','juglans','castanea']
  .map(genus=>TREE_TAXA.findIndex(t=>t?.id===genus));

export function stock(plan,row,i) {
  const {x,z,id}=site(plan,row,i);
  const {kinds,old}=plan;
  const fruit=kinds[hash(plan.seed,row,old?i:0)%kinds.length];
  const young=sample(id,4)<(old ? .1:.042);
  const size=young ? .54+.2*sample(id,5):(.87+.25*sample(id,5))*(old?1.18:1);
  const th=(plan.height||heights[fruit])*size;
  const rx=Math.min(plan.along*.55,th*widths[fruit]*(.87+.22*sample(id,6))*(young ? .8:1));
  return {x,z,seed:id%1000003,forest:false,tx:taxa[fruit],th,tc:rx*2,fruit};
}
