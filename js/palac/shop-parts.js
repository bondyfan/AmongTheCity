import { fittings } from './fittings.js';
import { front, H } from './plan.js';

// Both fitters draw in local shop coordinates. Make the physical target,
// emitter and visible diffuser from the same rectangle, at both detail levels.
export function shopParts(k,t) {
  const {a,b,u,v}=front(t),base=t.level*H;
  const part=fittings(k,t.id);
  const at=(x,z,y)=>[u-b*x-a*z,v+a*x-b*z,base+y];
  const solid=(x,z,y,w,d,h)=>k.solids.add(...at(x,z,y),a?d:w,a?w:d,h);
  function lamp(x,z,y,w,d,color,height=.045){
    const fixtures=k.lighting?.fixtures,start=fixtures?.mark();
    const corner=(s,j)=>at(x+s*w/2,z+j*d/2,y);
    k.quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1),color,'light',1);
    fixtures?.lamp('lamp',...at(x,z,y),a?d:w,a?w:d,height,start);
  }
  function panes(side,gap,bay,top,frame){
    const inner=gap/2+.0475,span=bay-.0475-Math.min(.3,bay*.4);
    const count=Math.ceil(span/2),step=span/count;
    for(let i=0;i<count;i++){
      const edge=inner+i*step, x=side*(edge+step/2);
      if(i)frame(side*edge);
      part('front'+side+'.'+i,()=>{
        solid(x,.12,.17,step,.055,top-.17);
        const corner=(s,y)=>at(x+s*step/2,.12,y);
        k.quad(corner(-1,.17),corner(1,.17),corner(1,top),corner(-1,top),0x98c9d4,'glass',.9);
      },'glass');
    }
  }
  return {part,panes,lamp,solid};
}
