import { H,flights,along,rise,openings,rotunda } from './plan.js';

// One bilinear lookup per surface. Each storey uses one strip of the
// atlas. Turn its north wing sideways and overlap 2 m for bilinear filtering.
// R contact, G light from fittings, B diffuse skylight, A flight shadow.
export const density=4, width=332*density, height=3*72*density;
export function pixel(x,z,level) {
  const offset=level*width*72*density;
  return offset+(z>=68*density?(x-120*density)*width+z+126*density:x+z*width);
}

const bounds=(u,v,w,d,pad)=>[
  Math.max(0,Math.floor((u+11-w-pad)*density)),
  Math.min(192*density,Math.ceil((u+11+w+pad)*density)),
  Math.max(0,Math.floor((v+2-d-pad)*density)),
  Math.min(200*density,Math.ceil((v+2+d+pad)*density)),
];
function painter(data,clip) {
  return function paint(n,u,v,w,d,pad,channel,value) {
    let [left,right,near,far]=bounds(u,v,w,d,pad);
    if(clip){
      left=Math.max(left,clip[0]);right=Math.min(right,clip[1]);
      near=Math.max(near,clip[2]);far=Math.min(far,clip[3]);
      if(left>=right||near>=far)return;
    }
    for(let z=near;z<far;z++)for(let x=left;x<right;x++){
      const a=(x+.5)/density-11,b=(z+.5)/density-2;
      // Skip the empty quadrant.
      if(a<110&&b>64)continue;
      const i=pixel(x,z,n)*4+channel;
      if(!value)data[i]=0;
      else{
        const strength=value(a-u,b-v)*255;
        if(strength>data[i])data[i]=Math.min(255,strength);
      }
      if(z>=67*density&&z<69*density){
        const copy=(n*width*72*density+(z>=68*density?x+z*width:(x-120*density)*width+z+126*density))*4+channel;
        data[copy]=data[i];
      }
    }
  };
}
const sq=x=>x*x;
const dist=(x,z,w,d)=>sq(Math.max(0,Math.abs(x)-w))+sq(Math.max(0,Math.abs(z)-d));
const pool=(paint,{n,u,v,w,d})=>paint(n,u,v,w,d,4,1,(x,z)=>Math.exp(-.32*dist(x,z,w,d)));

// The atlas stores the strongest fitting at each texel. Restore overlapping
// neighbours in the changed footprint without touching daylight or shadows.
export function relight(data,lamps,changed,items){
  const {n,u,v,w,d}=changed;
  const paint=painter(data,bounds(u,v,w,d,4));
  paint(n,u,v,w,d,4,1,null);
  for(const other of lamps){
    if(other.n!==n||Math.abs(other.u-u)>w+other.w+8.5||Math.abs(other.v-v)>d+other.d+8.5)continue;
    if(!items.get(other.id)?.off)pool(paint,other);
  }
}

export function bake(boxes,lamps) {
  const data=new Uint8Array(width*height*4);
  const paint=painter(data);
  for(const box of boxes){
    const {u,v,y,w,d,top,kind,du,dv}=box,n=Math.round(y/H);
    if(kind!=='wall'||n<0||n>2||Math.abs(y-H*n)>.18||top-y<.1)continue;
    const high=top-y>1.8;
    paint(n,u,v,w*Math.abs(du)+d*Math.abs(dv),w*Math.abs(dv)+d*Math.abs(du),high?1.7:.94,0,(x,z)=>{
      const r=dist(x*du+z*dv,z*du-x*dv,w,d);
      return .68/(1+38*r)+.28/(1+(high?2.8:7)*r);
    });
  }
  for(const lamp of lamps)pool(paint,lamp);
  for(const {level,box:[a,b,c,d]} of openings){
    if(level<1||level>2)continue;
    const w=(c-a)/2,l=(d-b)/2;
    paint(level-1,a+w,b+l,w,l,6,2,(x,z)=>Math.exp(-.12*dist(x,z,w,l)));
  }
  const {u,v,r}=rotunda;
  for(let n=0;n<3;n++)paint(n,u,v,r,r,6,2,(x,z)=>
    Math.exp(-.115*sq(Math.max(0,Math.sqrt(x*x+z*z)-r+.6))));
  for(const f of flights){
    if(f.level<0)continue;
    const [a,b,c,d]=f.box;
    paint(f.level,(a+c)/2,(b+d)/2,(c-a)/2,(d-b)/2,4,3,(x,z)=>{
      const [t,q]=along(f,x+(a+c)/2,z+(b+d)/2);
      const h=Math.max(0,rise(f,t)-.55);
      const gap=dist(t-f.len/2,q,f.len/2,f.r);
      return Math.exp(-gap/(.05+.19*h*h))*(.48+.5/(1+h*h*.9));
    });
  }
  return data;
}
