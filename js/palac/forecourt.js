import { BASE,worldAt } from './plan.js';

// Keep the gallery datum. Fan the landing out over the mapped square and
// meet the sampled street on all three sides. Metre grid, local coordinates.
const left=156,corner=171,right=181,bottom=-5,top=36;
export function forecourt(sample) {
  const rows=[];
  for(let u=left;u<=right;u++){
    const row=[];
    for(let v=bottom;v<=top;v++){
      if(u<corner&&v>0)break;
      const {x,z}=worldAt(u,v);
      const street=sample(x,z)-BASE;
      const slope=Math.max(0,(u-corner-1)/6,(corner-u)/6,(2-v)/7,(v-16)/8);
      const edge=Math.min(1,(right-u)/2,(u-left)/2,(v-bottom)/2,(top-v)/2);
      row[v-bottom]=Math.min(0,street+.115*edge)*Math.min(1,slope);
    }
    rows.push(row);
  }
  const at=(u,v)=>rows[u-left][v-bottom];
  return {
    height(u,v){
      if(u<left||u<corner&&v>=0||u>=right||v<bottom||v>=top)return -Infinity;
      const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
      // Same diagonal as Batch.quad, including the two sloping shoulders.
      return BASE+at(i,j)*(1-Math.max(a,b))+at(i+1,j+1)*Math.min(a,b)
        +(a>b?at(i+1,j)*(a-b):at(i,j+1)*(b-a));
    },
    draw(k){
      const p=(u,v)=>[u,v,at(u,v)];
      for(let u=left;u<right;u++)for(let v=bottom;v<(u<corner?0:top);v++)
        k.quad(p(u,v),p(u+1,v),p(u+1,v+1),p(u,v+1),0xaba8a1,'paving');
    }
  };
}
