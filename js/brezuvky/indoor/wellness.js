import { WOOD,BRASS,STONE,LAMP,SPA,RUG,black,ivory,oak,half,walnut } from './studio.js';
import { ivy } from './fittings.js';

function grotto(k,x,z,h,y=0) {
  const {rock,random,ball}=k;
  for(let i=0;i<17;i++) {
    const s=i/17,r=.62+.65*random();
    rock(x+random()*.46-.23,y+h*s,z+random()*.36-.18,r,.73,r,
      i%3?0xb39576:0x938469,STONE,random(),random(),random());
    if(i%4===0)for(let j=0;j<7;j++) {
      const a=j*2.39;
      ball(x-.46+.169*Math.cos(a),y+h*s+.19,z+.23+.169*Math.sin(a),
        .091,.028,.44,j%2?0x4d8737:0x274720,0,.91-j*.198,-a+half);
    }
  }
  ivy(k,x,y+h,z+.34,1.04);
}

function sauna(k) {
  const {box,block,cyl,rock,random,lamp}=k;
  box(18.34,3.004,-8.32,4,.136,5.027,0xbb713c,WOOD);
  for(let i=0;i<30;i++) {
    const color=i%3?0xd59b5a:0xdfa462;
    for(const x of [16.318,20.396])box(x,1.478,-10.71+i*.158,.113,2.951,.152,color,WOOD);
    if(i<26)box(16.446+i*.154,1.478,-10.697,.147,2.951,.112,color,WOOD);
  }
  for(let i=0;i<24;i++)box(16.531+i*.164,.023,-8.321,.143,.046,4.521,0xc99657,WOOD);
  for(const y of [.476,.923]) {
    for(let i=0;i<6;i++) {
      box(18.356,y,-10.563+i*.108+(.923-y)*1.311,3.967,.071,.097,0xe4ac68,WOOD);
      box(16.479+i*.108+(.923-y)*1.311,y,-7.988,.097,.071,3.859,0xe2a467,WOOD);
    }
    for(const x of [16.62,18.496,20.09])box(x,y*.5,-10.192+(.923-y)*1.311,.123,y,.51,oak,WOOD);
  }
  block(18.39,-10.088,4.135,1.32,1);
  block(16.982,-7.903,1.365,3.88,1);
  cyl(19.778,.38,-6.76,.813,.731,.813,black,BRASS);
  for(let i=0;i<18;i++)rock(19.56+random()*.434,.779+random()*.102,-6.96+random()*.434,.208,.172,.181,0x4e4438,STONE);
  block(19.773,-6.78,.86,.852,1);
  k.pot(19.691,1.116,-10.273,.381,.309,.381,0xb06533,WOOD);
  for(const height of [1.035,1.211])cyl(19.691,height,-10.273,.36,.023,.36,black,BRASS);
  cyl(19.691,1.271,-10.273,.321,.012,.321,walnut);
  k.rod(19.69,1.224,-10.277,19.442,1.586,-10.296,.036,oak,WOOD);
  for(let i=0;i<3;i++)box(17.212,1.013+i*.092,-10.219,.538,.093,.379,ivory,RUG);
  lamp(18.45,-9.41,2.931,.32);
}

function whirlpool(k) {
  const {box,block,lamp}=k;
  box(22.762,.347,-8.946,3.192,.692,2.84,0x854725,WOOD);
  box(22.762,.702,-8.946,3.265,.122,2.91,0x34383b,BRASS);
  box(22.762,.765,-8.946,2.817,.035,2.488,0x215d71,SPA);
  for(const u of [21.994,23.53])k.ball(u,.822,-10.229,.656,.209,.31,black);
  box(23.73,.779,-7.59,.523,.048,.134,0x536571,BRASS);
  for(let i=0;i<4;i++)k.cyl(23.602+i*.083,.813,-7.59,.058,.022,.058,i?ivory:0x50cdff,LAMP);
  for(let i=0;i<3;i++)box(22.762,.089*(i+1),-6.78-i*.307,2.52,.178*(i+1),.312,0xba7c4c,WOOD);
  block(22.762,-8.553,3.268,3.873,.806);
  for(const x of [21.14,22.43,23.72,24.46])grotto(k,x,-10.32,2.614);
  ivy(k,22.912,2.948,-9.68,3.21);
  lamp(22.762,-7.631,3.08,.274,0xb0eaff);
}

function gym({box,rod,block,cyl,lamp}) {
  for(const x of [25.427,26.691])box(x,1.36,-10.628,.094,2.711,.105,oak,WOOD);
  for(let i=1;i<12;i++)rod(25.444,.215*i,-10.606,26.69,.215*i,-10.606,.054,oak,WOOD);
  for(const z of [-7.86,-9.76]) {
    for(const x of [27.39,28.384])box(x,.66,z,.058,1.294,.099,ivory,BRASS);
    rod(27.39,1.281,z,28.384,1.281,z,.061,black);
    box(27.883,.164,z+.373,1.08,.316,1.642,0x393d43,BRASS);
    box(27.888,1.168,z,.793,.239,.142,black);
    block(27.883,z+.372,1.1,1.663,1.28);
  }
  cyl(25.881,1.482,-9.108,.583,1.586,.583,0x8e2033);
  rod(25.881,2.281,-9.108,25.881,3.092,-9.108,.032,black);
  block(25.881,-9.108,.58,.58,2.31);
  lamp(26.899,-8.44);
}

// Keep the fittings and all their collision bounds in the same frame
// when fitting the three wellness rooms into the bay west of the club.
export function spa(studio) {
  const scale=.782;
  const X=x=>11.165+(x-22.505)*scale;
  const k={...studio};
  for(const name of ['box','solid','cyl','rock','ball','pot']) {
    k[name]=(x,y,z,w,...rest)=>studio[name](X(x),y,z,w*scale,...rest);
  }
  k.rod=(x,y,z,u,v,w,...rest)=>studio.rod(X(x),y,z,X(u),v,w,...rest);
  k.block=(x,z,w,...rest)=>studio.block(X(x),z,w*scale,...rest);
  k.lamp=(x,...rest)=>studio.lamp(X(x),...rest);
  k.light=(x,...rest)=>studio.light(X(x),...rest);
  k.label=(text,x,...rest)=>studio.label(text,X(x),...rest);
  const {solid,box,light,label}=k;
  for(const x of [20.51,25.063])solid(x,1.54,-8.373,.144,3.08,5.044,0x765741,STONE);
  for(const [a,b,name] of [[16.21,20.51,'SAUNA'],[20.51,25.063,'VÍŘIVKA'],[25.063,28.8,'FITNESS']]) {
    const x=(a+b)/2,w=(b-a-1.602)/2;
    for(const s of [-1,1])solid(x+s*(w/2+.801),1.54,-5.87,w,3.08,.159,0x362a27,WOOD);
    box(x,2.738,-5.87,1.603,.689,.159,walnut,WOOD);
    label(name,x,2.717,-5.773,1.39,.298);
    light(x,-4.799);
  }
  sauna(k);whirlpool(k);gym(k);
  k.flush('Sauna, vířivka a fitness');
}
