import { H,rotunda,diagonal } from './plan.js';
import { fittings } from './fittings.js';

const glass=0x9fc8d0,gold=0xc69661,white=0xf2eee6,light=0xffecc9;
const {u,v,r}=rotunda;
const half=r+.85;
export const square=[u-half,v-half,u+half,v+half];
export const roofLights=[[41,23,57,50],[59,15.2,134,25.9],[141,34.8,154,117],[137,120,168,143.5]];

// Join the rectangular deck to a polygonal ring. Include the exact two
// angles of the cut for the comb, so neither rail crosses a moving lane.
export function drum(k,level) {
  const y=level*H,roof=level===3;
  const lights=k.lighting?.fixtures;
  const mid=Math.atan2(diagonal.dv,diagonal.du),da=Math.asin(diagonal.r/r);
  const angles=Array.from({length:64},(_,i)=>i*Math.PI/32);
  if(level===1){
    angles.push(mid-da,mid+da);
    angles.sort((a,b)=>a-b);
  }
  angles.push(2*Math.PI);
  const p=(a,d,h)=>[u+Math.cos(a)*d,v+Math.sin(a)*d,y+h];
  const corner=(a,h)=>p(a,half/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),h);
  for(let i=1;i<angles.length;i++){
    const a=angles[i-1],b=angles[i],m=(a+b)/2;
    const pass=level===1&&Math.abs(m-mid)<da;
    const radius=t=>pass?Math.cos(da)*r/Math.cos(t-mid):r;
    const edge=(t,h)=>p(t,radius(t),h);
    const rim=(bottom,top,c,mat,d=r)=>k.quad(p(a,d,bottom),p(b,d,bottom),p(b,d,top),p(a,d,top),c,mat);
    const strip=(h,d,e,c,mat)=>k.quad(p(a,d,h),p(b,d,h),p(b,e,h),p(a,e,h),c,mat);
    k.quad(edge(a,0),edge(b,0),corner(b,0),corner(a,0),roof?0xb7b9b5:0xf5efe4,roof?'stone':'tile');
    k.quad(edge(a,-.46),edge(b,-.46),corner(b,-.46),corner(a,-.46),0xf3efe7);
    const sector=pass?null:lights?.ring(level-1,Math.floor(m*32/Math.PI),...p(m,r+1.25,-.49));
    if(!pass){
      strip(-.48,r,r+2.25,0xa98166,'oak');
      const start=lights?.mark();
      strip(-.49,r+.21,r+.33,light,'light');
      strip(-.49,r+2.2,r+2.28,light,'light');
      if(sector){
        lights.bind(sector,start);
        for(const [d,w] of [[r+.27,.13],[r+2.24,.09]])
          lights.segment(sector,p(a,d,-.5),p(b,d,-.5),w,.02);
      }
      if(i%2===0)k.box(...p(m,r+1.35,-.52),.14,.14,.05,light,'lamp');
    }
    if(roof){
      k.quad(p(a,r,0),p(b,r,0),p(b,0,.26),p(a,0,.26),0xa3dafa,'glass');
      rim(-.46,0,white);
      continue;
    }
    if(pass)continue;
    rim(-.58,.04,white);
    const start=lights?.mark();
    rim(-.51,-.42,light,'light',r-.02);
    const [x,z]=p(m,r*Math.cos((b-a)/2),0);
    const section=(lo,h,kind)=>k.solids.add(x,z,y+lo,2*r*Math.sin((b-a)/2),.09,h,kind,-Math.sin(m),Math.cos(m));
    fittings(k,'drum'+level)(i,()=>{
      rim(.03,1.08,glass,'glass');
      section(.03,1.02,'glass');
    },'glass');
    rim(1.05,1.13,gold,'brass');
    strip(1.13,r-.05,r+.05,gold,'brass');
    strip(-.5,r,r+.16,light,'light');
    if(sector){
      lights.bind(sector,start);
      lights.segment(sector,p(a,r+.04,-.515),p(b,r+.04,-.515),.26,.096);
    }
    section(-.48,.51,'wall');
    section(1.05,.08,'rail');
    if(i%2===0)k.box(...p(b,r,.03),.033,.033,1.04,0x899498);
  }
  // The cut square's corners must still stop the camera and vertical rays.
  for(let i=0;i<80;i++){
    const w=2*half/80,x=(i+.5)*w-half,d=half-Math.sqrt(Math.max(0,r*r-x*x));
    for(const s of [-1,1])k.solids.add(u+x,v+s*(half-d/2),y-.46,w,d,.46,'slab');
  }
  if(roof)for(let i=-5;i<=5;i++){
    const t=i*1.48,len=2*Math.sqrt(r*r-t*t);
    k.box(u+t,v,y-.24,.11,len,.24,0x66757c);
    k.box(u,v+t,y-.26,len,.1,.24,0x78858c);
  }
}

export function railings(k,{box:[a,b,c,d],flight:f,level}) {
  const y=level*H;
  function rail(fixed,start,end,vertical,gap) {
    if(gap){
      const center=vertical?f.v:f.u;
      rail(fixed,start,center-f.r,vertical);
      rail(fixed,center+f.r,end,vertical);
      return;
    }
    const length=end-start;
    if(length<.01)return;
    const x=vertical?fixed:(start+end)/2,z=vertical?(start+end)/2:fixed;
    const w=vertical?.08:length,h=vertical?length:.08;
    k.box(x,z,y-.46,w+.1,h+.1,.5,white);
    k.box(x,z,y-.4,w+.13,h+.13,.066,light,'lamp');
    if(a>=171||a===22||level===2&&!f&&b<119){
      k.box(x,z,y,w+.1,h+.1,H-.46,white,'in',true);
      return;
    }
    const count=Math.ceil(length/2);
    for(let i=0;i<count;i++){
      const t=length*((i+.5)/count-.5);
      fittings(k,['rail',level,x,z].join('.'))(i,()=>{
        k.box(vertical?x:x+t,vertical?z+t:z,y,vertical?w:w/count,vertical?h/count:h,1.08,glass,'glass',true);
      },'glass');
    }
    k.box(x,z,y+1.06,w+.04,h+.04,.08,gold,'brass');
    for(let i=0;i<=count;i++)k.box(x+w*(i/count-.5),z+h*(i/count-.5),y,.038,.038,1.09,0x829098);
  }
  rail(a,b,d,true,f?.du<0);
  rail(c,b,d,true,f?.du>0);
  rail(b,a,c,false,f?.dv<0);
  rail(d,a,c,false,f?.dv>0);
}

export function skylight(k,[a,b,c,d]) {
  const north=d-b>c-a,length=north?d-b:c-a,width=north?c-a:d-b;
  const wave=a===59||a===141;
  const h=t=>3*H+(wave?1.18*Math.sin(t*Math.PI):0);
  const p=(x,t,z=0)=>north?[a+t*width,b+x,h(t)+z]:[a+x,b+t*width,h(t)+z];
  const steps=12;
  for(let j=0;j<steps;j++){
    const t=j/steps,q=(j+1)/steps;
    k.quad(p(0,t),p(0,q),p(length,q),p(length,t),0xa2d7f0,'glass');
    if(j%2===0)k.quad(p(0,t),p(length,t),p(length,t,-.16),p(0,t,-.16),0x637681);
    for(let i=0;i<=Math.ceil(length/4);i++){
      const x=Math.min(length,4*i);
      k.quad(p(x,t,.05),p(x,q,.05),p(x,q,-.29),p(x,t,-.29),white);
      k.quad(p(x,t,-.29),p(x,q,-.29),p(x+.12,q,-.29),p(x+.12,t,-.29),0x879293);
      if(!x||x===length)k.quad(p(x,t),p(x,q),p(x,q,-.46-h(q)+3*H),p(x,t,-.46-h(t)+3*H),white);
    }
  }
}

// Display returns follow the chamfers on the plan. Their backs meet the
// rectangular fitted shop modules, so there is no walkable pocket between.
export function returns(k,n){
  const y=n*H,part=fittings(k,'bay'+n);
  function bay(path,anchor,c) {
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i-1],[u,v]=path[i],l=Math.hypot(u-x,v-z);
      const at=(s,h)=>[x+(u-x)*s,z+(v-z)*s,y+h];
      const face=(h,t,col,m)=>k.quad(at(0,h),at(1,h),at(1,t),at(0,t),col,m);
      face(0,.35,c);
      const lights=k.lighting?.fixtures,start=lights?.mark();
      face(3.38,3.47,light,'light');
      if(lights){
        const [i,j,h]=at(.5,3.38),item=lights.add('trim',i,j,h);
        lights.segment(item,at(0,3.38),at(1,3.38),.1,.09);
        lights.bind(item,start);
        lights.pool(item,i,j,n,Math.abs(x-u),Math.abs(z-v));
      }
      face(3.47,4.35,c);
      face(4.35,H-.46,white);
      k.quad(at(0,.35),at(1,.35),[...anchor,y+.35],[...anchor,y+.35],0xd0a47b);
      k.quad(at(0,3.38),at(1,3.38),[...anchor,y+3.38],[...anchor,y+3.38],white);
      const count=Math.ceil(l/1.65);
      const solid=(t,h,length,height)=>k.solids.add(...at(t,h),length,.085,height,'wall',(u-x)/l,(v-z)/l);
      solid(.5,0,l,.35);
      solid(.5,3.38,l,H-.46-3.38);
      for(let j=0;j<count;j++){
        const a=j/count,b=(j+1)/count;
        k.box(...at(a,.35),.05,.05,3.03,0x4e5659);
        k.solids.add(...at(a,.35),.05,.05,3.03,'rail',(u-x)/l,(v-z)/l);
        part(anchor[0]+'.'+i+'.'+j,()=>{
          k.quad(at(a,.35),at(b,.35),at(b,3.38),at(a,3.38),0x93bacd,'glass');
          solid((a+b)/2,.35,l/count,3.03);
        },'glass');
      }
    }
  }
  if(n===0){
    bay([[135.3,26.8],[136.3,28.8],[138.1,30.6],[140.4,31.9],[141.5,32.3],[141.5,37.5]],[135.3,37.5],0x18181a);
    for(let j=0;j<6;j++)part('stand'+j,()=>{
      k.box(136.1+j*.82,35.9,y+.36,.66,.68,1.52-j%2*.5,j%2?0x252229:0xeee7d9,'in',true);
      part('item',()=>k.box(136.1+j*.82,35.9,y+1.88-j%2*.5,.35,.3,.44,j%3?0xb46265:0xc7954b));
    },'shelf');
    k.sign(141.56,34.9,y+3.9,'E',4.7,.68,'S E P H O R A',0x18181a);
  }else if(n===1){
    bay([[139,31.6],[140.3,32.4],[140.3,38]],[139,38],0x232125);
    k.sign(140.36,35.2,y+3.9,'E',4.8,.72,'Intimissimi',0x232125);
    bay([[154.8,33.7],[154.8,31.4],[156.9,29.9],[158.7,27.8],[161.2,27.8],[161.2,33.7]],[161.2,33.7],0x243e37);
    k.sign(159.95,27.72,y+3.93,'S',2.4,.68,'VERMONT',0x243e37);
    for(let j=0;j<3;j++)part('stand'+j,()=>{
      k.box(156.4+j*2,32.8,y+.36,1.45,.8,.42,0xcaad85,'in',true);
      part('item',()=>k.box(156.4+j*2,32.8,y+.78,.58,.35,1.3,[0x2d3e61,0xaf7251,0x585a41][j]));
    },'shelf');
  }
}

export function lounge(k){
  const part=fittings(k,'lounge');
  // Red upholstered seats on the ring looking into the main atrium.
  for(const a of [.28,.5,1.9,2.1,2.32,3.53,3.75,5.75,5.95])part(a,()=>{
    const x=u+9.65*Math.cos(a),z=v+9.65*Math.sin(a),y=H*2;
    k.box(x,z,y,1.13,1.05,.46,0x972939,'in',true);
    for(let j=-4;j<=4;j++){
      const t=a+j*.38;
      k.box(x+.55*Math.cos(t),z+.55*Math.sin(t),y+.45,.25,.25,.53,0xb33c46);
    }
  });
  for(const x of [158.5,164.5])for(const z of [125,139]){
    // Suspended light shades over the food court, visible from the loft.
    const lights=k.lighting?.fixtures,start=lights?.mark();
    const item=lights?.add('shade',x,z,2*H-.8);
    for(let j=0;j<12;j++){
      const pt=(i,d,h)=>[x+d*Math.cos(i*Math.PI/6),z+d*Math.sin(i*Math.PI/6),2*H+h];
      lights?.segment(item,pt(j,1.29,.6),pt(j+1,1.29,.6),.04,2.4);
      for(const h of [-.8,3])for(let i=0;i<5;i++){
        const d=.81+.48*(h<0?i+.5:4.5-i)/5,dy=(h<0?1.4:1.74)/5;
        lights?.segment(item,pt(j,d,h+i*dy),pt(j+1,d,h+i*dy),.12,dy);
      }
      for(const [a,b,r,s] of [[-.8,.6,.81,1.29],[.6,3,1.29,1.29],[3,4.74,1.29,.81]])
        k.quad(pt(j,r,a),pt(j+1,r,a),pt(j+1,s,b),pt(j,s,b),0xffbd9d,'light',.85+.14*Math.cos(j*.53));
    }
    if(item){
      lights.bind(item,start);
      lights.pool(item,x,z,2,2.6,2.6);
      lights.pool(item,x,z,1,1.8,1.8);
    }
  }
}
