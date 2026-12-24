import { COURT, COURT_YAW, courtXZ } from './stamps.js';

// Regulation doubles court in a slightly skewed enclosure. The practice
// wall and paired lights are visible in Pan Estate aerial 129. The clay
// colour and arrangement of gates are estimates for its operational period.
export function tennis(k) {
  k.zone('Kurt');
  const green=0x284339, tape=0xf5ebcf, steel=0x6a726e;
  const point=(u,y,v)=>{
    const [x,z]=courtXZ(u,v);
    return [x,COURT+y,z];
  };
  function box(u,y,v,w,h,d,col,kind,tilt=0) {
    k.box(...point(u,y,v),w,h,d,col,kind,tilt,COURT_YAW);
  }
  // Divide inclined lines into short local AABBs to keep gates clear.
  function barrier(u,v,U,V,h) {
    const n=Math.ceil(Math.hypot(U-u,V-v)/2.3);
    const [x0,z0]=courtXZ(u,v), [x1,z1]=courtXZ(U,V);
    const dx=(x1-x0)/n, dz=(z1-z0)/n;
    for(let i=0;i<n;i++) k.solid(x0+dx*(i+.5),COURT+h/2,z0+dz*(i+.5),
      Math.abs(dx)+.08,h,Math.abs(dz)+.08);
  }
  box(0,-.17,0,18,.34,35.6,0x8c4a3b,'clay');
  box(0,.006,0,10.97,.012,23.77,0x96513c,'clay');
  for(const s of [-1,1]) {
    for(const x of [4.115,5.485]) box(x*s,.019,0,.05,.009,23.77,tape);
    box(0,.019,11.85*s,11.02,.009,.08,tape);
    box(0,.019,6.4*s,8.23,.009,.05,tape);
    box(0,.019,11.76*s,.05,.009,.105,tape);
  }
  box(0,.02,0,.05,.009,12.8,tape);

  // The headband sags to 91.4 cm at the centre strap.
  for(const s of [-1,1]) {
    box(6.4*s,.55,0,.09,1.1,.09,green);
    box(6.4*s,1.11,0,.1,.036,.1,tape);
  }
  const height=x=>.914+.156*(x/6.4)**2;
  for(let i=-8;i<8;i++) {
    const a=i*.8, b=a+.8;
    k.face([point(a,.035,0),point(b,.035,0),point(b,height(b),0),point(a,height(a),0)],
      0x141b17,'net',[[a,0],[b,0],[b,height(b)],[a,height(a)]]);
    box((a+b)/2,(height(a)+height(b))/2,0,.81,.053,.025,tape);
  }
  box(0,.47,0,.046,.928,.04,tape);
  barrier(-6.43,0,6.43,0,1.06);

  function fence(u,v,U,V) {
    const len=Math.hypot(U-u,V-v), count=Math.ceil(len/2.95);
    k.face([point(u,.04,v),point(U,.04,V),point(U,3.55,V),point(u,3.55,v)],green,
      'wire',[[0,0],[len,0],[len,3.55],[0,3.55]]);
    for(let j=0;j<=count;j++) {
      const t=j/count;
      box(u+t*(U-u),1.77,v+t*(V-v),.066,3.62,.066,green);
    }
    for(const y of [.07,3.55]) k.rod(point(u,y,v),point(U,y,V),.043,green);
    barrier(u,v,U,V,3.6);
  }
  fence(-8.94,-17.74,8.94,-17.74);
  fence(-8.94,17.74,-6.9,17.74);
  fence(-5.1,17.74,8.94,17.74);
  fence(-8.94,-17.74,-8.94,1.4);
  fence(-8.94,3.1,-8.94,17.74);
  fence(8.94,-17.74,8.94,17.74);
  box(0,1.64,-17.43,10.5,3.28,.22,0xc0bcb0);
  box(0,.92,-17.3,10.5,.06,.05,0xf3ebd7);
  box(0,3.27,-17.43,10.6,.09,.32,green);
  barrier(-5.25,-17.39,5.25,-17.39,3.3);

  for(const s of [-1,1]) for(const v of [-14.7,0,14.7]) {
    const u=s*9.15;
    k.rod(point(u,-.2,v),point(u,6.25,v),.115,steel);
    box(u,6.13,v,.11,.08,1.28,steel);
    for(const t of [-1,1]) {
      const head=(dx,y,w,h,col,kind)=>k.box(...point(u+dx,y,v+t*.41),w,h,.55,col,kind,
        0,COURT_YAW,-s*.64);
      head(0,6.37,.19,.4,0x283137);
      head(-s*.083,6.293,.038,.34,0xfff7dc,'lamp');
    }
  }
  // Umpire's ladder on the west sideline.
  for(const t of [-1,1]) {
    k.rod(point(-7.45,0,t*.32),point(-7.45,2.4,t*.32),.036,green);
    k.rod(point(-6.73,0,t*.32),point(-7.03,2.25,t*.32),.036,green);
    k.rod(point(-7.45,2.19,t*.32),point(-7.03,2.19,t*.32),.036,green);
  }
  for(let j=1;j<=6;j++) box(-6.73-j*.043,.273*j,0,.13,.04,.68,green);
  box(-7.24,1.94,0,.47,.09,.68,0xbe502e);
  box(-7.46,2.26,0,.08,.28,.69,0xb54a29);
  barrier(-7.5,0,-6.74,0,2.35);
  for(const v of [-5,5]) {
    for(let j=0;j<4;j++) box(-8.43+j*.127,.49,v,.116,.065,2.44,0xbd8551,'wood');
    for(const t of [-1,1]) box(-8.25,.25,v+t*.92,.42,.49,.09,green);
    barrier(-8.3,v-1.22,-8.3,v+1.22,.55);
  }
}
