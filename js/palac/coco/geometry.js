import { fittings } from '../fittings.js';

// Design coordinates (across, into the shop, up). Only this adapter knows
// the mall frame. Physical boxes and the local lighting use the same frame.
export const paint=0, steel=1, leather=2, tiles=3, stone=4, mirror=5, led=6, wall=7, pane=8, quilt=9;
export const black=0x171820, nickel=0xb9c2c9, enamel=0xe3e6ee;
const tau=2*Math.PI;

export function studio(k,{u,v,a,b,width,depth},y,detail) {
  const sx=width/8,sz=depth/10;
  const point=([x,z,h])=>[u-b*x*sx-a*z*sz,v+a*x*sx-b*z*sz,y+h];
  function solid(x,z,w,d,h,base=0){
    const [U,V]=point([x,z,0]);
    return k.solids.add(U,V,y+base,a?d*sz:w*sx,a?w*sx:d*sz,h);
  }
  function target(...args){
    if(k.solids.fixture)solid(...args).rayOnly=true;
  }
  function partition(left,right,thickness,height,base=0){
    const [x,z]=point([...left,0]),[i,j]=point([...right,0]);
    const len=Math.hypot(i-x,j-z);
    k.solids.add((x+i)/2,(z+j)/2,y+base,len,thickness,height,'wall',(i-x)/len,(j-z)/len);
  }
  // Flat tag in UV.x selects a finish in the single shop batch.
  function face(p,q,r,s,c,m=paint,gain=1){
    k.quad(point(p),point(q),point(r),point(s),c,m===pane?'cocoGlass':'coco',gain,[m,0,m,0]);
  }
  function belt(bottom,top,c,m){
    for(let i=0;i<bottom.length;i++){
      const j=(i+1)%bottom.length;
      face(bottom[i],bottom[j],top[j],top[i],c,m);
    }
  }
  function block(base,h,c,m){
    const cap=base.map(([x,z,y])=>[x,z,y+h]);
    face(...cap,c,m);face(...base,c,m);
    belt(base,cap,c,m);
  }
  function box(x,z,h,w,d,l,c,m,hit=false){
    const i=x-w/2,j=x+w/2,p=z-d/2,q=z+d/2;
    block([[i,p,h],[j,p,h],[j,q,h],[i,q,h]],l,c,m);
    if(hit)solid(x,z,w,d,l,h);
    else target(x,z,w,d,l,h);
  }
  function bar([x,z],[u,v],h,t,l,c,m){
    const f=t/(2*Math.hypot(u-x,v-z)),a=(v-z)*f,b=(x-u)*f;
    block([[x+a,z+b,h],[u+a,v+b,h],[u-a,v-b,h],[x-a,z-b,h]],l,c,m);
  }
  function spin(x,z,profile,c,m,n=detail?12:8,ratio=1){
    let prev;
    for(const [r,h] of profile){
      const ring=Array.from({length:n},(_,i)=>[x+r*Math.cos(i*tau/n),z+r*ratio*Math.sin(i*tau/n),h]);
      if(prev)belt(prev,ring,c,m);
      prev=ring;
    }
  }
  const cylinder=(x,z,h,r,l,c,m,n)=>spin(x,z,[[r,h],[r,h+l],[0,h+l]],c,m,n);

  // Rounded pads with a rolled edge. Form the seat in the horizontal
  // plane or turn the same cross section upright for the padded back.
  function pad(x,z,h,w,d,l,c,vertical=0,m=leather){
    const edge=Math.min(.042,l*.3,w*.19,d*.19);
    let prev;
    for(const [offset,inset] of [[0,edge],[edge,0],[l-edge,0],[l,edge]]){
      const loop=[],r=Math.min(.074,w*.35,d*.35)-inset;
      for(const [i,j,angle] of [[1,1,0],[-1,1,1],[-1,-1,2],[1,-1,3]]){
        const steps=detail?2:1;
        for(let k=0;k<=steps;k++){
          const a=Math.PI*.5*(angle+k/steps);
          const u=i*(w/2-r-inset)+r*Math.cos(a),v=j*(d/2-r-inset)+r*Math.sin(a);
          loop.push(vertical?[x+vertical*(offset-l/2),z+u,h+v+d/2]:[x+u,z+v,h+offset]);
        }
      }
      if(prev)belt(prev,loop,c,m);
      if(offset===0||offset===l){
        const center=vertical?[x+vertical*(offset-l/2),z,h+d/2]:[x,z,h+offset];
        for(let i=0;i<loop.length;i+=2)face(center,loop[i],loop[i+1],loop[(i+2)%loop.length],c,m);
      }
      prev=loop;
    }
  }
  return {point,face,bar,box,spin,pad,cylinder,solid,partition,detail,target,part:fittings(k,181)};
}
