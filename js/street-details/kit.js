import { at, bar, box, drum } from '../propkit.js';
import { hash32 } from '../seeded.js';

// Keep independent choices independent of load order and of the palette
// sequence used for the parent prop. Survey points are in decimetres.
export const roll = (kind,x,z) =>
  hash32(kind+'/'+Math.round(x*10)+'/'+Math.round(z*10))/4294967296;

// Local metres, with Y up. Copy the pair returned by propkit.at before
// computing another point (at uses one shared scratch pair).
export function frame(sink,col,x,y,z,h) {
  function P(u,a,v) {
    const [px,pz]=at(x,z,h,u,v);
    return [px,y+a,pz];
  }
  function block(u,a,v,w,t,d,hex,turn=0) {
    box(sink,...P(u,a,v),w,t,d,h+turn,...col(hex),true);
  }
  function ring(u,a,v,t,r,R,n,hex,cap=0) {
    const [px,py,pz]=P(u,a,v);
    drum(sink,px,pz,py,py+t,r,R,n,...col(hex),cap);
  }
  function line(a,b,t,hex) {
    bar(sink,...P(...a),...P(...b),t,...col(hex));
  }
  function face(a,b,c,d,hex) {
    sink.quad(...P(...a),...P(...b),...P(...c),...P(...d),...col(hex));
  }
  function tile(u,a,v,w,d,hex) {
    const l=u-w/2,r=u+w/2;
    face([l,a,v+d/2],[r,a,v+d/2],[r,a,v-d/2],[l,a,v-d/2],hex);
  }
  return {P,block,ring,line,face,tile};
}

// Reserve four tiny positive V codes, on the geometry codec's uint16
// grid. Keep the entire street batch eligible for normalized UV packing.
export const TAG={chalk:4/65535,leaf:5/65535,paper:6/65535,cloth:7/65535};
export function tag(sink,mark,value) {
  if (!sink.ln) return;
  for(let i=mark/3*2;i<sink.ln.length;i+=2) {
    sink.ln[i]=0;
    sink.ln[i+1]=value;
  }
}
