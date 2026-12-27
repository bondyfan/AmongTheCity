import { INTERIOR } from '../config.js';
import { box } from '../panel-view.js';
import { local } from '../panel-plan.js';

const black=0x2c3032, brass=0xc89b53, ivory=0xf1e8ce;
const paint=[0x395b60,0x405e4e,0x8e5037,0x49607b];

export function commonDetail(put,b,s) {
  const w=b.hx*2,h=b.hy*2,z=b.hz,seed=b.common.seed;
  const ink=paint[seed%paint.length];
  if (b.propType==='mailbox') {
    const cols=w>1 ? 3 : 2;
    const dx=w/cols,dy=h/4;
    for (let i=0;i<cols;i++) for (let j=0;j<4;j++) {
      const x=(i-(cols-1)/2)*dx, y=(j+.5)*dy;
      put(x,y,z+.014,dx-.013,dy-.012,.028,j===3?ink:s.dado,'enamel');
      put(x,y+.048,z+.031,dx-.08,.037,.018,black,'paint');
      put(x,y+.069,z+.047,dx-.068,.022,.041,s.trim,'brushed');
      put(x-.041,y-.044,z+.031,.147,.052,.017,ivory,'paint');
      put(x-.041,y-.038,z+.042,.066+((i+j)%3)*.018,.009,.006,black,'paint');
      put(x+.113,y-.043,z+.045,.031,.032,.02,brass,'enamel');
    }
  } else if (b.propType==='whiteboard') {
    put(0,h/2,z+.006,w-.067,h-.067,.019,0xb47c53,'veneer');
    for (let i=0;i<3;i++) {
      const x=(i-1)*.261, y=.34+.067*((seed+i)%3);
      put(x,y,z+.019,.226,.301,.009,[ivory,0xd1e8eb,0xeed999][i],'paint');
      put(x,y+.13,z+.03,.02,.02,.019,0xae4526,'round');
      for (let j=0;j<6;j++)
        put(x,y+.075-.031*j,z+.026,.174-(j%3)*.023,j ? .006 : .023,.005,ink,'paint');
    }
  } else if (b.propType==='fireext') {
    put(0,h*.49,z*.3,w+.014,h,2*z+.031,0xbd301d,'plastic');
    put(0,h*.49,z*1.35,.143,.21,.023,ivory,'paint');
    put(0,h+.075,0,.057,.16,.064,black,'enamel');
    put(.073,h+.151,0,.216,.041,.087,black,'enamel');
    put(-.132,h-.13,0,.032,.445,.042,black,'enamel');
  } else if (b.propType==='pram' || b.propType==='bike') {
    const bike=b.propType==='bike',r=bike ? .306 : .139;
    for (const dir of [-1,1]) {
      const x=(w/2-r)*dir;
      put(x,r-(bike ? .34 : .22)+.019,0,r*2,r*2,.093,black,'spindle');
      put(x,r-(bike ? .34 : .22)+.019,0,r*1.68,r*1.68,.105,0x999c92,'spindle');
    }
    put(w*.34,h+.14,0,.046,.33,.041,black,'brushed');
    put(w*.34,h+.32,0,.044,.058,.391,black,'spindle');
    if (!bike) put(-.219,h+.065,0,.481,.229,.53,ink,'fabric');
    else put(-.27,h+.08,0,.293,.156,.198,0x573928,'plastic');
  } else {
    put(0,h+.01,0,w+.03,.029,2*z+.02,s.wood,'veneer');
    for (const x of [-1,1])
      put(x*(w/2-.038),h/2,z+.012,.075,h,.038,black,'enamel');
    for (let j=0;j<3;j++)
      put(0,.09+(h-.14)*j/2,z+.021,w,.042,.057,s.wood,'veneer');
    if (b.propType==='rack') {
      for (let j=0;j<2;j++) for (let i=0;i<4;i++) {
        const x=(i-1.5)*.735;
        const height=Math.min(h*.36,.54+((seed+i+j)%3)*.13);
        const y=.115+(h-.14)*j/2+height*.5;
        put(x,y,z+.023,.687,height,.048,[0xad794d,0xc79962,0x927453][(seed+i+j)%3],'paint');
        put(x-.124,y,z+.05,.219,.119,.012,ivory,'paint');
      }
    } else if (b.propType==='shelf') for (let j=0;j<4;j++) {
      const x=(j%2-.5)*w*.395,y=.423+(j>>1)*h*.445;
      put(x,y,z+.022,.326,.468,.021,paint[(seed+j)%4],'paint');
      put(x,y+.056,z+.035,.127,.069,.014,ivory,'paint');
    }
  }
}

export function landingDetail(model,fi,items,headers,style) {
  const p=model.plan,f=p.floors[fi];
  const cv=f.corridorV;
  if (cv==null) return;
  for (const b of headers) {
    const {u,v}=local(p.fr,b.x,b.z);
    const side=Math.sign(cv-v);
    if (Math.abs(Math.abs(v-cv)-INTERIOR.corridorW/2)>.03 || b.hz>.092 || b.hx<.44) continue;
    const r=f.rooms.find(q=>q.flat && u>q.u0 && u<q.u1 &&
      Math.abs((side>0?q.v1:q.v0)-v)<.04);
    if (!r) continue;
    const c=paint[(p.id+fi+r.flat)>>>0 & 3];
    const put=(x,y,d,w,h,t,col,key)=>items.push(box(p,u+x,f.y+y,v+d*side,w,h,t,col,0,key));
    // The mat stays outside the jamb. The small brass plaque is fixed to
    // the lintel itself, even when no full-width wall adjoins the opening.
    put(0,.019,.446,.844,.017,.508,c,'rug');
    if (b.hy<.118) continue;
    put(0,2.246,.112,.29,.12,.034,c,'enamel');
    for (let i=0;i<1+(r.flat-1)%4;i++)
      put(-.091+i*.061,2.246,.136,.021,.065,.016,brass,'brushed');
  }
  if (!p.lift) return;
  const shaft=p.lift.shaft, side=p.lift.doorOnV1?1:-1;
  const u=(shaft.u0+shaft.u1)/2, v=side===1?shaft.v1:shaft.v0;
  const put=(x,y,d,w,h,t,col,key)=>items.push(box(p,u+x,f.y+y,v+d*side,w,h,t,col,0,key));
  // Existing solid lift door, no working call button on this plan.
  for (const dir of [-1,1]) {
    put(dir*.28,1.05,.062,.546,2.087,.026,style.ink,'brushed');
    put(dir*.603,1.058,.136,.114,2.124,.061,style.trim,'brushed');
  }
  put(0,2.147,.14,1.316,.088,.059,style.trim,'brushed');
}
