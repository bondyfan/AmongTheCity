import { H } from './plan.js';
import { entrance as centre,west,east,gallery } from './bridge-plan.js';

const steel=0x757d83, shadow=0x494f55, zinc=0xb3b9bb, concrete=0x939393;
const sides=[-1,1];

// The four corners of a box at its two ends. This also handles the
// battered posts and the raking sides of the V piers without extra meshes.
function member(k,a,b,width,depth,colour,vertical=false) {
  const alongU=a[0]!==b[0];
  const corner=(p,i,j)=>[
    p[0]+(vertical||!alongU?i*width/2:0),
    p[1]+(vertical?j*depth/2:alongU?i*width/2:0),
    p[2]+(vertical?0:j*depth/2)
  ];
  const end=p=>[corner(p,-1,-1),corner(p,1,-1),corner(p,1,1),corner(p,-1,1)];
  const l=end(a),r=end(b);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    k.quad(l[i],l[j],r[j],r[i],colour,'stone');
  }
  k.quad(...l,colour,'stone');
  k.quad(...r,colour,'stone');
}

function rail(k,u,v,x,z,y,top=y,flare=0) {
  const length=Math.hypot(x-u,z-v),n=Math.ceil(length/1.76);
  const at=(t,h,out=0)=>[u+(x-u)*t+(u===x?out:0),v+(z-v)*t+(v===z?out:0),y+(top-y)*t+h];
  for(const [h,w,d,c] of [[.13,.08,.105,steel],[.93,.058,.07,zinc],[1.13,.096,.082,zinc]]){
    member(k,at(0,h,flare*h),at(1,h,flare*h),w,d,c);
  }
  k.quad(at(0,.15,flare*.15),at(1,.15,flare*.15),at(1,.93,flare*.93),at(0,.93,flare*.93),
    0xb9c0c3,'grating',1,[0,0,length/.052,21]);
  for(let i=0;i<=n;i++){
    const t=i/n;
    member(k,at(t,-.16),at(t,1.14,flare*1.14),.078,.078,zinc,true);
    if(flare){
      member(k,at(t,-.49,-flare),at(t,.16),.14,.116,steel,true);
      k.box(...at(t,-.32,-flare*.4),.21,.13,.1,shadow,'stone');
    }
    if(!i)continue;
    const a=at((i-.5)/n,0);
    k.solids.add(a[0],a[1],a[2]-.13,u===x?.1:length/n,v===z?.1:length/n,1.34,'rail');
  }
}

function surface(k,s) {
  const {u,v,x,z,y,top,count,alongV}=s;
  const w=x-u,d=z-v,a=(u+x)/2,b=(v+z)/2;
  if(count){
    for(let i=0;i<count;i++){
      const t=(i+.5)/count,h=s.height(t);
      const p=alongV?a:u+w*t,q=alongV?v+d*t:b;
      k.box(p,q,h-.26,alongV?w:w/count,alongV?d/count:d,.26,concrete,'stone','step');
      const edge=(i+(top<y?1:0))/count;
      k.box(alongV?a:u+w*edge,alongV?v+d*edge:b,h-.043,alongV?w:.058,alongV?.058:d,.049,steel,'stone');
    }
  }else if(y===top){
    k.box(a,b,y-.32,w,d,.32,concrete,'stone','slab');
  }else{
    const at=(t,h)=>alongV?[a,v+t*d,y+(top-y)*t+h]:[u+t*w,b,y+(top-y)*t+h];
    member(k,at(0,-.16),at(1,-.16),alongV?w:d,.32,concrete);
    // Short underside contacts preserve the space beneath the ramp.
    const n=Math.ceil(Math.max(w,d));
    for(let i=0;i<n;i++){
      const p=at((i+.5)/n,-.32);
      k.solids.add(...p,alongV?w:w/n,alongV?d/n:d,.32,'step');
    }
  }
}

function span(k,plan) {
  const {ground}=plan;
  // Paired girders with a red soffit and transverse outriggers. The
  // underside stays above the trolleybus wires all the way across.
  for(const [v,z,y,top] of [[-21.5,0,H,H],[-36.3,-21.5,gallery,H],[-46.3,-36.3,gallery,gallery]]){
    const at=(t,x,h)=>[centre+x,v+(z-v)*t,y+(top-y)*t+h];
    member(k,at(0,0,-.33),at(1,0,-.33),3.97,.055,0x762d30);
    for(const d of sides){
      for(const [x,h,w,depth,c] of [[1.14,-.46,.21,.23,shadow],[1.14,-.59,.34,.06,steel],[2.09,-.16,.114,.34,steel]]){
        member(k,at(0,d*x,h),at(1,d*x,h),w,depth,c);
      }
    }
    const n=Math.ceil((z-v)/1.76);
    for(let i=0;i<n;i++){
      k.box(...at(i/n,0,-.5),4.24,.125,.17,shadow,'stone');
      if(i%2===0)k.box(...at(i/n,0,.002),4.08,.025,.004,steel,'stone');
    }
    for(const d of sides)member(k,at(0,d*1.94,.014),at(1,d*1.94,.014),.16,.038,steel);
  }
  rail(k,east,-36.3,east,-21.5,gallery,H,.15);
  rail(k,east,-21.5,east,0,H,H,.15);
  rail(k,west,-46.3,west,-36.3,gallery,gallery,-.15);
  rail(k,west,-36.3,west,-21.5,gallery,H,-.15);
  rail(k,west,-21.5,west,-5,H,H,-.15);
  rail(k,west,-3.1,west,0,H,H,-.15);
  rail(k,east,-46.3,east,-38.5,gallery,gallery,.15);

  for(const [v,y] of [[-5.8,H],[-21.5,H],[-35.9,gallery+.04]]){
    const base=ground(centre,v);
    k.box(centre,v,base-.5,.98,.85,.67,0x939391,'stone','pier');
    k.box(centre,v,y-.83,2.88,.5,.24,shadow,'stone','pier');
    for(const side of sides){
      const leg=(t,d=0)=>[centre+side*(.18+t*.96),v+d,base+.14+t*(y-.88-base)];
      member(k,leg(0),leg(1),.29,.43,steel,true);
      for(const d of sides)member(k,leg(0,d*.21),leg(1,d*.21),.35,.04,zinc,true);
      for(let j=0;j<5;j++)k.solids.add(...leg(j/5),.44,.47,(y-.88-base)/5,'pier');
    }
  }
}

function stairsAndRamp(k,{mid,turn,landing,ground,north,street,foot}) {
  rail(k,79.8,-5,79.8,-1.2,mid);
  for(const v of [-5,-1.2])rail(k,79.8,v,81.8,v,mid);
  for(const v of [-5,-3.1]){
    rail(k,81.8,v,88.15,v,mid,H);
    rail(k,88.15,v,west,v,H);
  }
  for(const v of [-3.1,-1.2])rail(k,81.8,v,88.15,v,mid,north);
  k.box(80.65,-3.1,north-.4,.37,3.54,mid-north+.1,0x922730,'stone','pier');
  for(const [v,y] of [[-4.05,H],[-2.15,north]]){
    member(k,[81.8,v,mid-.26],[88.15,v,y-.26],1.86,.19,steel);
  }
  for(const v of [-36.3,-38.5])rail(k,east,v,110.7,v,gallery,turn);
  for(const v of [-38.5,-40.7])rail(k,east,v,110.7,v,street,turn);
  for(const v of [-36.3,-40.7])rail(k,110.7,v,113,v,turn);
  rail(k,113,-40.7,113,-36.3,turn);
  for(const u of [101.4,111.7]){
    const base=ground(u,-38.5);
    for(const side of sides){
      const h=side===1?gallery:street,y=u>110?turn:h+(turn-h)*(u-east)/(110.7-east);
      k.box(u,-38.5+side,base-.5,.26,.34,y-base+.23,steel,'stone','pier');
    }
  }

  for(const u of [45.5,47.4])rail(k,u,-54.3,u,-49.55,landing,foot);
  for(const u of [47.4,49.3])rail(k,u,-54.3,u,-49.55,landing,gallery);
  for(const u of [45.5,49.3])rail(k,u,-56,u,-54.3,landing);
  rail(k,45.5,-56,49.3,-56,landing);
  k.box(47.4,-55.1,-2,3.42,.34,landing+1.7,steel,'stone','pier');
}

// The gallery does not follow the storey height of the flats. Give the
// street side a continuous band of shop windows above its own sill.
function galleryWindows(k) {
  const y=gallery,w=98.4,mid=50+w/2,pitch=w/16,frame=0x3f515e;
  k.box(mid,-49.16,y-.29,w,.52,3.55,frame,'stone','wall');
  k.box(mid,-48.89,y-.22,w,.15,.51,0xbcb8aa,'stone');
  k.box(mid,-47.98,y+3.22,w,2.95,.28,0xb8b2a1,'stone');
  k.box(mid,-46.48,y+3.22,w,.095,.34,steel,'stone');
  for(let i=0;i<16;i++){
    const u=50+pitch*i;
    k.box(u+pitch/2,-48.85,y+2.64,pitch-.1,.22,.52,[0x485267,0x597379,0x90604f,0x385779][i%4],'stone');
    k.box(u+pitch/2,-47.45,y+3.18,1.26,.19,.05,0xf2e5c4,'light');
    for(let j=0;j<4;j++){
      const x=u+(j+.5)*pitch/4;
      const tint=[0x354858,0x476170,0x42576a,0x304352][(i+j)%4];
      k.box(x,-48.86,y+.28,pitch/4-.066,.08,2.32,tint,'mirror');
      k.box(x,-48.8,y+2.12,pitch/4,.065,.052,zinc,'stone');
      k.box(x-pitch/8,-48.79,y,.072,.10,2.66,zinc,'stone');
      if(j===i%2+1){
        k.box(x,-48.75,y+.015,pitch/4-.08,.12,.17,frame,'stone');
        k.box(x+.54,-48.68,y+.92,.051,.08,.54,zinc,'stone');
      }else{
        k.box(x,-48.81,y+.32,pitch/4-.13,.043,.045,0x889da5,'stone');
      }
    }
  }
}

function arcade(k,{pavilion}) {
  galleryWindows(k);
  // Leave the balcony open to the existing shops behind it.
  for(const [a,b] of [[47.4,west],[east,148.5]]){
    rail(k,a,-46.3,b,-46.3,gallery);
    const n=Math.ceil((b-a)/6);
    for(let j=0;j<=n;j++){
      const u=a+.25+(b-a-.5)*j/n;
      k.box(u,-46.3,gallery-.53,.53,.42,.64,0xd3c6a9,'stone');
      if(j%2===0||j===n)k.box(u,-46.6,-2,.44,.55,gallery+1.69,0x334573,'stone','pier');
    }
  }
  rail(k,47.4,-49.55,47.4,-46.3,gallery);
  rail(k,49.3,-49.55,50,-49.55,gallery);

  // The grey glazed cube, set back from the bridge and the cycleway.
  const y=pavilion,h=7.15;
  k.box(83,-35,y-.5,7.86,7.17,h+.5,0x43525b,'stone','pier');
  for(const d of sides){
    for(let j=0;j<6;j++)for(let i=0;i<5;i++){
      const colour=[0x697980,0x52636c,0x879497][(i+j)%3];
      k.box(79.75+1.3*j,-35+d*3.59,y+i*1.43,1.25,.06,1.37,colour,'mirror');
      k.box(83+d*3.94,-37.95+1.18*j,y+i*1.43,.06,1.13,1.37,colour,'mirror');
    }
    for(let j=0;j<=6;j++){
      k.box(79.1+1.3*j,-35+d*3.62,y,.065,.09,h,zinc,'stone');
      k.box(83+d*3.97,-38.54+1.18*j,y,.09,.065,h,zinc,'stone');
    }
  }
  k.box(83,-35,y+h,8.07,7.39,.13,zinc,'stone');
}

export function drawBridge(k,plan) {
  for(const section of plan.sections)surface(k,section);
  span(k,plan);
  stairsAndRamp(k,plan);
  arcade(k,plan);
}
