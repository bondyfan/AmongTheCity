import { BASE,H,local,worldAt } from './plan.js';
import { axis,grade,halfWidth as W,threshold,mouth,end,apron } from './garage-plan.js';

const concrete=0xa7a6a0,white=0xf5f3e8,red=0xd82631,dark=0x323d46,gold=0xf2bc28,blue=0x1753a1;
const gateV=166,mid=axis(gateV);

// Sloped surfaces are continuous quads. Retaining walls are sampled in
// short collision strips, away from the wheels even on the curved apron.
export function ramp(k,sample) {
  const height=(v,u=0)=>grade(v,k.solids.street,axis(v)+u)-BASE;
  const pt=(u,v,h=0)=>[axis(v)+u,v,height(v,u)+h];
  const strip=(a,b,v,len,h,col,m='in')=>k.quad(pt(a,v,h),pt(b,v,h),pt(b,v+len,h),pt(a,v+len,h),col,m);
  const road=(u,v)=>{const p=worldAt(u,v);return sample(p.x,p.z)-BASE;};
  // Close the cut against both independent roads and their sloping median.
  // Leave a small overlap behind the shader cut to cover its rounding margin.
  for(const [a,b] of [[-W,-1],[-1,1],[1,W]]){
    k.quad(pt(a,mouth),pt(b,mouth),pt(b,mouth+.08,-.85),pt(a,mouth+.08,-.85),dark,'stone');
    strip(a,b,mouth-.16,.16,.008,dark,'stone');
  }
  const rims=[121.96,137.04].map(edge=>{
    const a=road(edge,threshold),b=road(edge,mouth);
    return t=>a+(b-a)*(t-threshold)/(mouth-threshold);
  });
  for(let v=end;v<mouth;v++){
    const outside=v>=threshold,m=outside?'stone':'in',y=height(v);
    if(outside){
      for(const [a,b] of [[-W,-1],[-1,1],[1,W]])strip(a,b,v,1,0,0x767578,m);
    }else strip(-W,W,v,1,0,0x777777,'light');
    strip(-.06,.06,v,1,.012,white,m);
    for(const dir of [-1,1]){
      const x=dir*W;
      strip(x-dir*.37,x-dir*.28,v,1,.013,white,m);
      const wall=(t,h)=>[axis(t)+x,t,h];
      const edge=dir<0?121.96:137.04;
      const top=t=>outside?Math.max(rims[dir<0?0:1](t)+.34,height(t,x)+.24):height(t)+3.18;
      k.quad(pt(x,v),pt(x,v+1),wall(v+1,top(v+1)),wall(v,top(v)),concrete,m);
      const stripe=(a,b,c)=>k.quad(pt(x-dir*.02,v,a),pt(x-dir*.02,v+1,a),pt(x-dir*.02,v+1,b),pt(x-dir*.02,v,b),c,m);
      if(v<218){stripe(0,.35,dark);stripe(.93,1.14,red);}
      strip(x,x-dir*.25,v,1,.17,Math.floor(v/2)%2?dark:gold,m);
      k.quad(pt(x-dir*.25,v),pt(x-dir*.25,v+1),pt(x-dir*.25,v+1,.17),pt(x-dir*.25,v,.17),dark,m);
      const X=axis(v+.5)+x,dx=axis(v+1)-axis(v),len=Math.hypot(dx,1);
      k.solids.add(X,v+.5,y-.6,len+.01,.39,top(v)-y+1.4,'wall',dx/len,1/len);
      if(outside){
        const lip=t=>wall(t,top(t));
        const outer=t=>[edge,t,road(edge,t)+.025];
        const back=t=>[axis(t)+x+dir*.24,t,top(t)-.31];
        k.quad(lip(v),lip(v+1),back(v+1),back(v),0xb9b9b3,m);
        k.quad(back(v),back(v+1),outer(v+1),outer(v),0xa19e96,m);
        k.quad(outer(v),outer(v+1),[edge,v+1,-4],[edge,v,-4],concrete,m);
        for(const t of [v,v+1])if(t===mouth||t===threshold){
          k.quad(outer(t),back(t),[back(t)[0],t,-4],[edge,t,-4],concrete,m);
          k.quad(back(t),lip(t),wall(t,-4),[back(t)[0],t,-4],concrete,m);
        }
        if(v%3===0)k.box(X,v,top(v),.068,.068,.8,dark,m);
        k.quad(wall(v,top(v)+.72),wall(v+1,top(v+1)+.72),wall(v+1,top(v+1)+.79),wall(v,top(v)+.79),dark,m);
      }
    }
    if(!outside){
      strip(-W,W,v,1,3.18,0x64666a);
      if(v%4===0){
        k.box(mid,v,y+2.99,2*W,.27,.15,0x55595b);
        for(const x of [-2.6,2.6])k.box(mid+x,v,y+2.92,1.92,.17,.07,0xfff9db,'tunnel');
      }
    }
    if(v%16===8)for(const d of [-1,1]){
      const u=d*2.52;
      strip(u-.1,u+.1,v-1,2,.021,white);
      const a=pt(u,v+1.6*d,.025);
      k.quad(pt(u-.61,v+.36*d,.025),pt(u+.61,v+.36*d,.025),a,a,white);
    }
  }
  // Header, signed height gauge, lane lights and recessed cheeks.
  const y=height(threshold);
  k.box(mid,196.27,y+2.8,11.3,.96,2.13,dark,'stone');
  for(const d of [-1,1]){
    k.box(mid+d*5.22,196.1,y-.16,.55,.92,4.76,concrete,'stone',true);
    k.box(mid+d*2.55,196.8,y+3.45,4.81,.06,.87,d<0?blue:red);
    k.sign(mid+d*2.55,196.86,y+3.89,'N',4.6,.69,d<0?'P   VJEZD   ↓':'⊖   VÝJEZD',d<0?blue:red);
    k.box(mid+d*2.55,195.8,y+2.63,1.32,.32,.13,d<0?0x3cff8a:0xfe3e34,'light');
    k.sign(mid+d*2.55,195.6,y+3.03,'S',4.8,.57,d>0?'VÝJEZD   ↑':'⊖',d>0?blue:red);
  }
  k.sign(mid,197.03,y+3.18,'N',2.45,.41,'2,10 m',white,red);
  for(let j=0;j<20;j++)k.box(mid-4.75+.5*j,196.94,y+2.75,.5,.12,.17,j%2?white:red);
  for(const d of [-1,1])k.box(mid+d*4.74,198,y+1.25,.1,.18,1.35,0xffefd1,'light');
  // Separated approaches and a right-only exit onto Masarykovo náměstí.
  const point=(u,v,h)=>[u,v,apron(u,v,k.solids.street)-BASE+h];
  for(let v=275;v<281.25;v+=.25){
    const pave=(u,b,h,c)=>k.quad(point(u,v,h),point(b,v,h),point(b,v+.25,h),point(u,v+.25,h),c,'stone');
    for(let i=0;i<8;i++){
      const u=129.8+.775*i;
      pave(u,Math.min(136,u+.775),.013,0x676662);
    }
    if(v>=276&&v<279.25)for(let i=0;i<5;i++)pave(130.2+i*1.11,130.75+i*1.11,.03,white);
  }
  for(let i=0;i<32;i++){
    const u=116+i*2,v=288.65+i*.034;
    k.box(u,v,road(u,v)-.11,1.97,.52,.92,i%2?white:red,'stone',true);
  }
  for(const [u,v,side,text] of [[128.4,275,'S','→'],[122.5,243,'N','P   ↓   PALÁC']]){
    const h=road(u,v);
    k.box(u,v,h-.12,.09,.09,2.9,dark,'stone',true);
    k.sign(u,v+(side==='N'?.07:-.07),h+2.35,side,3.3,1.07,text,blue);
  }
  k.box(mid,gateV,-H,1,10,.21,gold);
  k.solids.add(mid,gateV,-H,1,10,.62,'kerb');
  for(const d of [-1,1]){
    k.box(mid,gateV+d*2.6,-H+.2,.7,.69,1.53,0x138358,'in',true);
    k.box(mid,gateV+d*2.6,-H+.68,.75,.66,.9,white);
    k.box(mid,gateV+d*2.6,-H+1.05,.79,.43,.33,dark);
    k.box(mid,gateV+d*2.6,-H+.87,.78,.28,.05,0x39df91,'light');
    k.box(mid+d*.24,gateV,-H+.2,.4,.5,.91,red);
    k.box(mid+d*2.58,gateV,-H+2.45,4.07,.2,.47,dark);
    k.sign(mid+d*2.58,gateV-d*.12,-H+2.68,d<0?'N':'S',3.9,.45,d<0?'↓   ODEBERTE LÍSTEK':'↑   VÝJEZD',dark);
  }
}

export function moveArms(mall,dt,car) {
  if(!mall.arms){
    const k=mall.k;
    mall.arms=[-1,1].map(d=>{
      for(let j=0;j<10;j++)k.box(d*(.17+j*.34),0,0,.34,.1,.105,j%2?white:red,'light');
      const arm=k.flush('Závora');
      arm.position.set(mid+d*.44,-H+1,-gateV);
      const collision=k.solids.add(mid+d*2.14,gateV,-H+1,3.4,.12,.12);
      return {arm,d,open:0,collision};
    });
  }
  const pos=car&&local(car.x,car.z);
  for(const a of mall.arms){
    const along=pos&&(gateV-pos.v)*a.d;
    const on=pos&&Math.abs(pos.u-mid-a.d*2.5)<2.7&&car.y<BASE-2&&
      along<15&&(along>=0||along> -5&&a.open>0);
    a.open=Math.min(1,Math.max(0,a.open+dt*(on?2.45:-1.6)));
    a.arm.rotation.z=a.d*a.open*1.52;
    a.arm.scale.x=1-.5*a.open; // retract under the low tunnel ceiling
    a.collision.raised=a.open>.76;
  }
}
