import { stairY } from './site.js';
const oak=0x663c28, red=0x9d1426, brass=0xd4a35a, white=0xfff1d8, dark=0x36211c;
function sign(g,w,h) {
  g.fillStyle='#530b16';g.fillRect(0,0,w,h);
  g.strokeStyle='#e7b874';g.lineWidth=7;g.strokeRect(10,10,w-20,h-20);
  g.textAlign='center';g.fillStyle='#ffe2ad';
  g.font='bold '+h*.52+'px Georgia, serif';g.fillText('MOULIN ROUGE',w*.5,h*.60,w*.92);
  g.font='bold '+h*.158+'px Arial';g.fillText('W E L L N E S S    P A R T Y    H O T E L',w/2,h*.85);
}
function plaque(text) {
  return (g,w,h)=>{
    g.fillStyle='#530b16';g.fillRect(0,0,w,h);
    g.strokeStyle='#e7b874';g.lineWidth=7;g.strokeRect(10,10,w-20,h-20);
    g.textAlign='center';g.fillStyle='#ffe2ad';
    g.font='bold '+h*.62+'px Georgia, serif';g.fillText(text,w/2,h*.725,w*.9);
  };
}

function windmill({box,rod}) {
  const x=-5.87,y=9.33,z=-5.6;
  rod([x-.25,y,z],[x+.48,y,z],.42,brass,'lamp');
  for(let i=0;i<4;i++) {
    const a=.56+i*Math.PI/2;
    const at=(d,u)=>[x,y+Math.cos(a)*d-Math.sin(a)*u,z+Math.sin(a)*d+Math.cos(a)*u];
    rod(at(.1,0),at(2.06,0),.083,red,'neon');
    for(const side of [-.244,.244])rod(at(.53,side),at(2.06,side),.054,brass,'lamp');
    for(let j=0;j<=5;j++)rod(at(.53+j*.306,-.244),at(.53+j*.306,.244),.043,brass);
  }
  box(-5.56,8.35,z,.12,1.42,.97,white);
}

export function frontage(k,windowAt) {
  const {box,block,rod,label,solid}=k;
  // Upper landing on the retaining wall and a carpet on every stair tread.
  block(-9.3,-5.45,-.26,3.126,-11.2,4.2,0xdac9ac);
  for (const [a,b] of [[-11.2,-8.49],[-6.11,4.2]])
    box(-7.375,3.138,(a+b)/2,3.85,.024,b-a,0x297549,'felt');
  // The runner meets the interior carpet at 3.17, over a continuous 3.15 landing.
  box(-7.375,3.148,-7.3,3.85,.044,2.38,0x389455,'felt');
  box(-5.325,3.13,-7.3,.25,.08,1.8,0x389455,'felt');
  for(let i=0;i<18;i++) {
    const x=-14.55+i*.3, y=stairY(x);
    box(x,y/2-.117,-7.3,.3,y+.19,2.61,0xaf9e88);
    box(x,y-.01,-7.3,.301,.02,2.32,0x2a8549,'felt');
    box(x-.152,y-.088,-7.3,.012,.178,2.32,0x247344,'felt');
    box(x-.128,y+.003,-7.3,.026,.015,2.32,0xc0ad81);
    solid(x-.15,x+.15,-.2,y-.01,-8.6,-6);
  }
  for(const z of [-8.74,-5.86]) {
    rod([-14.7,.91,z],[-9.3,4.16,z],.065,brass);
    for(let i=0;i<7;i++) {
      const x=-14.7+i*.9,y=-.08+i*3.23/6;
      rod([x,y-.1,z],[x,y+1,z],.05,dark);
      solid(x-.47,x+.47,-.15,y+.94,z-.07,z+.07);
    }
    for(const x of [-14.45,-10.2]) {
      const y=stairY(x)+1.16;
      rod([x,y-1.2,z],[x,y,z],.078,dark);
      k.part('bulb','lamp',white,x,y,z,.265,.29,.265);
    }
  }
  for(const [a,b] of [[-11.2,-8.64],[-5.96,4.2]]) {
    block(-9.35,-9.22,3.1,3.42,a,b,white);
    for(let z=a;z<=b;z+=.87)box(-9.3,3.76,z,.043,.9,.046,dark);
    block(-9.34,-9.24,4.08,4.16,a,b,oak);
    solid(-9.4,-9.18,3.1,4.16,a,b);
  }
  for(const z of [-11.2,4.14]){
    for(let i=0;i<=6;i++) box(-9.29+i*.66,3.64,z,.043,1,.05,dark);
    block(-9.29,-5.4,4.08,4.16,z-.04,z+.04,oak);
    solid(-9.3,-5.4,3.1,4.16,z-.06,z+.06);
  }
  for (const z of [-5.02,-2.91,-.92]) windowAt(k,-5.45,4.65,z,-1,1.51,1.5,true);
  for (const z of [-7.71,-3.53]) windowAt(k,-5.55,7.36,z,-1,1.46,1.89,z< -7);
  for(const z of [-8.25,-6.35]) {
    box(-5.49,4.37,z,.3,2.54,.12,oak);
    box(-5.78,5.23,z+(z< -7?-.44:.44),.21,.38,.21,white,'lamp');
  }
  box(-5.49,5.54,-7.3,.29,.13,2.02,oak);
  // Pair of open timber doors with three lights in each leaf and a fixed fanlight.
  for(const s of [-1,1]) {
    const z=-7.3+s*.847;
    box(-5.353,5.722,-7.3+s*.429,.285,.318,.788,0x82919a);
    box(-5.511,5.722,-7.3+s*.429,.045,.268,.753,0x536673);
    for(const x of [-5.476,-6.275])box(x,4.329,z,.072,2.351,.078,dark,'wood');
    box(-5.876,3.535,z,.762,.729,.069,oak,'wood');
    for(let i=0;i<8;i++)box(-6.201+i*.093,3.549,z,.013,.599,.075,dark);
    for(const y of [3.97,4.46,4.95,5.44])box(-5.876,y,z,.865,.077,.081,dark,'wood');
    box(-5.876,4.69,z,.746,1.42,.022,0xb5c6cf,'glass');
    rod([-6.16,4.088,z-.073*s],[-6.16,4.408,z-.073*s],.039,brass);
    solid(-6.318,-5.45,3.15,5.495,z-.05,z+.05);
  }
  for(const z of [-8.185,-7.3,-6.415])box(-5.51,5.736,z,.088,.376,.071,dark);
  box(-5.51,5.918,-7.3,.092,.073,1.86,dark);
  box(-6.07,6.31,-5.6,1.46,.24,10.22,white);
  for(let i=0;i<8;i++)box(-6.74,6.45+i*.12,-5.6,.145,.116,10.04,i%2?0x845037:oak,'wood');
  for(let j=0;j<12;j++)box(-6.68,6.9,-10.5+j*.89,.14,1.23,.061,dark);
  label(-6.83,6.89,-6.3,5.85,1.05,-Math.PI/2,sign);
  windmill(k);
  // Walnut panelling and glazed door leaves, parked open beside the lower portal.
  for(const side of [-1,1]) {
    const w=side<0?4.25:6.54;
    box(side*(1.2+w/2),1.53,.036,w,3.16,.071,0x442b24,'wood');
    const leaf=side<0?.93:1.27,centre=1.225+leaf*.5;
    box(side*centre,1.23,.159,leaf,2.46,.073,0x354549);
    for(const dx of [1.25,centre+leaf/2-.02])box(side*dx,1.24,.2,.08,2.51,.1,brass);
    for(const y of [.12,.78,2.42])box(side*centre,y,.2,leaf,.064,.1,oak);
    rod([side*1.42,.87,.29],[side*1.42,1.42,.29],.042,brass);
    box(side<0?-5.207:2.7,2.21,.25,.16,.53,.18,white,'lamp');
    box(side<0?-5.207:2.7,2.5,.25,.23,.09,.24,dark);
  }
  // The gates are shut to vehicles. Pedestrians enter from the lower hall.
  for(const [x,z,s] of [[-3.69,.105,1],[3.84,-11.246,-1]]) {
    box(x,1.277,z,2.855,2.585,.089,dark);
    for(let i=0;i<9;i++)box(x,.182+i*.278,z+s*.061,2.717,.263,.058,0x624638,'wood');
    box(x,.83,z+s*.106,.48,.126,.055,brass);
  }
  box(0,2.94,.76,6.38,.22,1.61,oak,'wood');
  label(0,2.93,1.58,2.51,.49,0,plaque('KLUB'));
  box(35,-.014,6.6,1.98,.039,3.2,0x297e45,'felt');
}
