import { front,H } from '../plan.js';
import { sheet,style } from './atlas.js';
import { stock } from './art.js';
import { shopParts } from '../shop-parts.js';

export const coal=0x292b30, steel=0x9aa8ae, white=0xfffaf0, oak=0xc08b59, walnut=0x765042;
export const warm=0xffebbc,cold=0xe6f9ff;
export const directions=[-1,1];

// All measurements are local metres. Positive z is into the unit, y is the
// bottom of a box or print. Only this adapter knows the four public sides.
export function studio(k,t,detail){
  const {u,v,a,b,width:w,depth:d}=front(t),base=t.level*H,prints=sheet(k);
  const point=(x,z,y)=>[u-b*x-a*z,v+a*x-b*z,base+y];
  function box(x,z,y,width,depth,h,c,m='in',hit=false){
    // The three interior materials are double sided. Flat inserts, LED
    // strips and the low-LOD trim need no hidden back or four tiny edges.
    const flat=detail?.065:.125;
    if(!hit&&m!=='stone'){
      if(depth<=flat&&depth<=width&&depth<=h)
        return face([x-width/2,z,y],[x+width/2,z,y],[x+width/2,z,y+h],[x-width/2,z,y+h],c,m);
      if(width<=flat&&width<=depth&&width<=h)
        return face([x,z-depth/2,y],[x,z+depth/2,y],[x,z+depth/2,y+h],[x,z-depth/2,y+h],c,m,.85);
      if(h<=flat&&h<=width&&h<=depth)return strip(x,z,y+h/2,width,depth,c,m);
    }
    k.box(...point(x,z,y),a?depth:width,a?width:depth,h,c,m,hit);
  }
  function hit(x,z,y,width,depth,h){
    k.solids.add(...point(x,z,y),a?depth:width,a?width:depth,h);
  }
  function face(p,q,r,s,c,m='in',shade=1,uv){
    k.quad(point(...p),point(...q),point(...r),point(...s),c,m,shade,uv);
  }
  // A quarter turn of +1 faces right, 2 faces towards the back wall.
  function panel(key,x,z,y,width,h,turn=0,fit=false){
    const print=prints.get(key);
    const {ratio}=print;
    let uv=print.uv;
    // Crop, never squash, a row of goods on a narrow end cap.
    if(stock[key]&&width<h*1.8){
      const inset=(uv[2]-uv[0])*(1-width/(h*1.8))*.5;
      uv=[uv[0]+inset,uv[1],uv[2]-inset,uv[3]];
    }
    if(fit){width=Math.min(width,h*ratio);h=Math.min(h,1.2*width/ratio);}
    const i=width*.5*Math.cos(turn*Math.PI/2),j=width*.5*Math.sin(turn*Math.PI/2);
    face([x-i,z-j,y],[x+i,z+j,y],[x+i,z+j,y+h],[x-i,z-j,y+h],0xffffff,'retail',1,uv);
  }
  function top(key,x,z,y,w,d){
    const i=w/2,j=d/2;
    face([x-i,z-j,y],[x+i,z-j,y],[x+i,z+j,y],[x-i,z+j,y],0xffffff,'retail',1,prints.get(key).uv);
  }
  function strip(x,z,y,w,d,c,m='in'){
    const i=w/2,j=d/2;
    face([x-i,z-j,y],[x+i,z-j,y],[x+i,z+j,y],[x-i,z+j,y],c,m);
  }
  // Tapered circular and oval sections with a closed top. Avoid stacks
  // of tiny boxes for dishes, lamps, round tables, bins and bottles.
  function round(x,z,y,r,h,c,rt=r,ratio=1,m='in',n=detail?(r<.24?6:8):(r<.24?4:6)){
    const at=(i,r,y)=>[x+Math.cos(i*2*Math.PI/n)*r,z+Math.sin(i*2*Math.PI/n)*r*ratio,y];
    for(let i=0;i<n;i++){
      face(at(i,r,y),at(i+1,r,y),at(i+1,rt,y+h),at(i,rt,y+h),c,m,.84+.16*Math.cos(2*Math.PI*(i+2)/n));
      if(i%2===0)face([x,z,y+h],at(i,rt,y+h),at(i+1,rt,y+h),at(i+2,rt,y+h),c,m);
    }
  }
  const label=(key,x,z,y,w,h,turn=0)=>panel(key,x,z,y,w,h,turn,true);
  const gap=Math.min(w-.72,Math.max(2.3,Math.min(w*.5,['market','cinema'].includes(t.kind)?8:5.7)));
  return {box,face,round,panel,strip,top,hit,label,w,d,gap,t,detail,...shopParts(k,t),...style(t),brand:'brand'+t.id,lineKey:'line'+t.id};
}

export function till(g,x,z,y,accent=g.trim){
  const {box,detail}=g;
  box(x,z,y,.23,.21,.14,coal);
  box(x,z,y+.14,.39,.08,.27,coal);
  box(x,z-.046,y+.165,.33,.014,.21,0x8bcede,'light');
  if(detail){
    box(x,z-.06,y+.19,.32,.016,.035,accent);
    box(x+.32,z-.09,y,.135,.2,.082,0x3d4449);
    box(x+.32,z-.09,y+.083,.101,.13,.009,0x8dbf9c,'light');
  }
}
export function light(g,x,z,y,r,c,glow=warm){
  const {box,round,detail}=g;
  box(x,z,y+.2,.023,.023,4.48-y,c);
  if(detail)round(x,z,y,r,.23,c,r*.52);
  else box(x,z,y,r*1.65,r*1.65,.23,c);
  g.lamp(x,z,y-.021,r*1.28,r*1.28,glow,.028);
}
export function plant(g,x,z,y,r=.2,c=0xf1e4cf){
  g.round(x,z,y,r*.72,r*1.7,c,r);
  for(const s of [-1,0,1])g.round(x+s*r*.59,z,y+r*1.44,r*.12,r*(s===0?2.72:1.87),
    [0x477647,0x39643a,0x659049][s+1],r*.52,1.1,'in',4);
}
export function counter(g,x,z,w,body=g.bg,cap=white,y=.97,d=.8){
  const {box,strip}=g;
  strip(x,z,.043,w+.16,d+.16,0x8d8377);
  box(x,z,0,w,d,y,body,'in',true);
  box(x,z,y,w+.07,d+.07,.075,cap);
  box(x,z-d/2-.014,.07,w,.026,.102,coal);
  return y+.075;
}

// Merchandise wraps both faces and the end cap. A single collider covers
// the full rack regardless of the number of shelf lips on the active LOD.
export function rack(g,x,z,l,key,h=1.64,width=.79,back=coal){
  const keyId='rack'+Math.round(x*100)+'.'+Math.round(z*100);
  g.part(keyId,()=>stockedRack(g,x,z,l,key,h,width,back),'shelf');
}
function stockedRack(g,x,z,l,key,h,width,back){
  const {box,panel,strip,detail}=g;
  strip(x,z,.041,width+.18,l+.18,0x999084);
  box(x,z,0,width,l,h,back,'in',true);
  const bays=Math.max(1,Math.ceil(l/3.25)),span=l/bays;
  for(const s of directions)for(let i=0;i<bays;i++){
    panel(key,x+s*(width*.5+.012),z-l/2+span*(i+.5),.14,span-.038,h-.2,s);
  }
  panel(key,x,z-l*.5-.014,.14,width-.035,h-.2);
  panel(key,x,z+l*.5+.014,.14,width-.035,h-.2,2);
  if(detail)for(let i=1;i<3;i++)box(x,z,.14+(h-.2)*i/3,width+.085,l+.06,.031,white);
  box(x,z,h,width+.047,l+.038,.055,back);
}
export function wallStock(g,keys,y=.25,h=2.32){
  const {box,w,d,panel}=g;
  const n=Math.ceil((w-.5)/3.6),span=(w-.5)/n;
  box(0,d-.44,0,w-.44,.48,h+y+.12,coal,'in',true);
  for(let i=0;i<n;i++)panel(keys[i%keys.length],(i-(n-1)/2)*span,d-.696,y,span-.05,h);
  box(0,d-.72,y+h+.025,w-.48,.09,.046,cold,'light');
}

export function bays(g,keys,h=1.65,start=3.4,end=g.d-1.9){
  const {w}=g,rows=Math.max(1,Math.floor(w/5.8));
  if(w<3.4||end-start<1)return;
  for(const s of directions){
    const count=Math.ceil((end-start)/5.6),len=(end-start+1.25)/count-1.25;
    for(let i=0;i<rows;i++){
      const x=s*(w/2-.76-i*2.83);
      if(Math.abs(x)<1.26)continue;
      for(let j=0;j<count;j++){
        const key=keys[(i+j+(s>0?1:0))%keys.length];
        rack(g,x,start+len/2+j*(len+1.25),len,key,i===0?h+.36:h);
      }
    }
  }
}
