import { H,onFlight,rise } from './plan.js';
import { fittings } from './fittings.js';

// Solid cheeks are oriented prisms. A diagonal must have the same clear
// width as an axial flight, also at the joint with the circular gallery.
export function flight(k,f) {
  const {du,dv,r,len,level,stairs}=f,y=level*H;
  const pt=(t,q,h)=>[...onFlight(f,t,q),y+rise(f,t)+h];
  const face=(a,b,c,d,color,m)=>k.quad(pt(...a),pt(...b),pt(...c),pt(...d),color,m);
  const across=(a,b,q,w,h,col,m)=>face([a,q-w/2,h],[b,q-w/2,h],[b,q+w/2,h],[a,q+w/2,h],col,m);
  const side=(a,b,q,h,top,col,m)=>face([a,q,h],[b,q,h],[b,q,top],[a,q,top],col,m);
  const n=stairs?31:Math.ceil(len/.4),step=len/n;
  const lights=k.lighting?.fixtures;
  const cheeks=stairs?[-r,r]:[-r,0,r];
  // The moving handrail runs just inside the fixed gallery guard. At the
  // landing the glass would otherwise occupy the same plane as the guard.
  const inset=q=>q-Math.sign(q)*.18;
  for(const q of cheeks){
    const part=fittings(k,'flight'+f.id+'.'+q);
    for(let i=0;i<n;i+=4)part(i,()=>{
      const line=inset(q);
      for(let j=i;j<Math.min(n,i+4);j++){
        const [x,z,h]=pt((j+.5)*step,line,0);
        k.solids.add(x,z,h+.09,step,.055,.91,'glass',du,dv);
        side(j*step,(j+1)*step,line,.09,1,0x87b2bc,'glass');
      }
    },'glass');
  }
  // The continuous LEDs on the two cheeks have independent drivers.
  const strips=lights&&!stairs?[-r,r].map(q=>lights.add('belt',...pt(len/2,q,-.06))):null;
  for(let i=0;i<n;i++){
    const a=i*step,b=a+step,t=(a+b)/2;
    across(a,b,0,r*2,-.55,0x899397,'brushed');
    if(stairs){
      const h=rise(f,t),low=h-rise(f,a),high=h-rise(f,b);
      face([a,-r,low],[a,r,low],[b,r,high],[b,-r,high],0xd2ccc1);
      face([a,-r,low],[a,r,low],[a,r,low-.18],[a,-r,low-.18],0x746e68);
    }
    for(const q of cheeks){
      const [x,z,h]=pt(t,q,0);
      k.solids.add(x,z,h-.54,step+.005,.11,.63,'wall',du,dv);
      const line=inset(q);
      k.solids.add(...pt(t,line,1),step+.005,.125,.09,'rail',du,dv);
      side(a,b,line,1,1.09,0x1d2123);
      across(a,b,line,.125,1.09,0x181b1e);
      side(a,b,q,-.55,.09,0x46525b,'brushed');
      across(a,b,(line+q)/2,.15+Math.abs(line-q),.09,0x9ea5a8,'brushed');
      if(!stairs&&q){
        const edge=q+Math.sign(q)*.018;
        const start=lights?.mark();
        side(a,b,edge,-.08,-.035,0xf5ebca,'light');
        if(strips){
          const item=strips[q<0?0:1];
          lights.bind(item,start);
          // The cheek's solid extends 55 mm each way. Place the thin
          // target on its visible outer face, following the incline.
          const lip=q+Math.sign(q)*.059;
          for(let j=0;j<4;j++){
            const l=a+j*step/4;
            lights.segment(item,pt(l,lip,-.085),pt(l+step/4,lip,-.085),.02,.06+rise(f,l+step/4)-rise(f,l));
          }
        }
        if(f.id===154){
          const lo=i%2?-.51:-.13,hi=i%2?-.13:-.51;
          face([a,edge,lo],[b,edge,hi],[b,edge,hi+.06],[a,edge,lo+.06],0xb8c3c4,'brass');
        }
      }
    }
  }
  // No low crawl space behind the truss.
  k.solids.add(...onFlight(f,len*.51),y,.18,r*2,2.25,'wall',du,dv);
  for(const end of [0,len]){
    const sign=end?-1:1;
    across(end-.56*sign,end,0,r*2,.035,0x858889);
    if(stairs)continue;
    for(const dir of [-1,1]){
      const q=dir*r/2,light=dir===sign?0x4ffd93:0xff5247;
      across(end-.49*sign,end-.45*sign,q,r-.23,.045,0xffcb49);
      across(end-.36*sign,end-.14*sign,q,.06,.05,light,'light');
      for(const s of [-1,1])face([end-.25*sign,q+s*.14,.05],[end-.24*sign,q+s*.21,.05],
        [end-.07*sign,q,.05],[end-.16*sign,q,.05],light,'light');
    }
  }
}
