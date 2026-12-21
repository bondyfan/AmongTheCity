import { H } from './plan.js';

// Stationary display geometry in the garage batch, with no actors, vehicle
// IDs or networking. Leave the cross aisles, terminals and EV bays free.
const paints=[0x9ea5a8,0x354763,0x992d2c,0x33373a,0xc0c3c0,0x375050,0xf2eee6,0x384454];
export function parked(k,u,v,north,seed) {
  const turn=seed%2?1:-1, col=paints[seed%paints.length],black=0x202327;
  const length=seed%3===0?2.07:2.26,roof=seed%4===0?1.63:1.46;
  const pt=(x,z,h)=>[u+turn*(north?x:z),v+turn*(north?z:-x),h-H];
  const box=(x,z,h,w,d,l,c)=>{
    const [a,b]=pt(x,z,h);
    k.box(a,b,h-H,north?w:d,north?d:w,l,c);
  };
  k.solids.add(u,v,-H,north?1.79:length*2,north?length*2:1.79,roof);
  const panel=(a,b,c,d,p)=>k.quad(pt(...a),pt(...b),pt(...c),pt(...d),p);
  panel([-1,-length,.032],[1,-length,.032],[1,length,.032],[-1,length,.032],0x494945);
  box(0,0,.2,1.75,2*length,.56,col);
  box(0,0,.76,1.72,2*length-.24,.12,col);
  const back=seed%4?-1.24:-1.6;
  for(const a of [-1,1]){
    panel([a*.87,-length+.12,.88],[a*.87,1.14,.88],[a*.69,.51,roof],[a*.69,back,roof],0x253442);
    box(a*.86,0,.25,.08,3.98,.12,black);
    box(a*.83,.93,.91,.36,.19,.12,col);
    box(a*.76,-.28,.88,.08,.08,roof-.88,black);
    box(a*.62,-length,.56,.45,.06,.17,0xe03123);
    box(a*.62,length,.53,.42,.04,.16,0xdbe5e2);
    for(const z of [-1.34,1.36]){
      const rim=(i,r,x)=>[a*x,z+r*Math.cos(i*Math.PI/5),.33+r*Math.sin(i*Math.PI/5)];
      for(let i=0;i<10;i++){
        panel(rim(i,.33,.79),rim(i+1,.33,.79),rim(i+1,.33,.92),rim(i,.33,.92),black);
        panel(rim(i,.33,.92),rim(i+1,.33,.92),rim(i+1,.2,.92),rim(i,.2,.92),black);
        panel(rim(i,.2,.92),rim(i+1,.2,.92),rim(0,0,.92),rim(0,0,.92),0x999999);
      }
    }
  }
  for(const [z,t] of [[-length+.12,back],[1.14,.51]])
    panel([-.87,z,.88],[.87,z,.88],[.69,t,roof],[-.69,t,roof],0x354554);
  box(0,(back+.51)/2,roof-.025,1.42,.51-back,.05,col);
  box(0,-length,.5,.5,.04,.135,0xece9df);
  box(0,length,.33,1.04,.04,.18,black);
}
