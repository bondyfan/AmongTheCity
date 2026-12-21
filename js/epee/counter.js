import { cup, shade, plant } from './tables.js';

const lime=0xffefd7, wood=0xc28e60, walnut=0x472d28, brass=0xb4844b;
const metal=0xada394, white=0xfffaf0, black=0x292124;

function machine(k,x,y,z) {
  const {box,drum,rod}=k;
  box(x,y+.046,z,.89,.091,.54,metal);
  box(x,y+.245,z-.154,.89,.43,.239,white);
  box(x,y+.397,z,.896,.158,.54,white);
  box(x,y+.504,z,.889,.071,.51,metal);
  for(const s of [-1,1]) {
    box(x+.427*s,y+.256,z,.049,.46,.452,white);
    drum(x+.179*s,y+.277,z+.09,.15,.095,.15,metal);
    rod([x+.175*s,y+.245,z+.09],[x+.225*s,y+.237,z+.32],.043,black);
    rod([x+.336*s,y+.32,z+.175],[x+.389*s,y+.135,z+.262],.016,metal);
    cup(k,x+.179*s,y+.091,z+.12);
    for(let i=0;i<4;i++){
      drum(x+.179*s+i*.042-.063,y+.392,z+.28,.02,.023,.02,i?black:0xe49947,.44,[Math.PI/2,0,0]);
      drum(x-.318+i*.213,y+.591,z+s*.108,.134,.089,.134,white);
    }
  }
  const a=x-.733;
  drum(a,y+.195,z,.219,.39,.219,black);
  drum(a,y+.409,z,.285,.145,.285,metal);
  drum(a,y+.584,z,.239,.237,.239,0x4a2d1f);
  drum(a,y+.718,z,.258,.025,.258,black);
  box(a,y+.235,z+.108,.166,.216,.127,metal);
}

function casework(k,x,z) {
  const {box,drum,oval,solid}=k;
  box(x,.218,z,2.1,.414,.75,walnut,0,0,3);
  box(x,.9,z-.33,2.1,.98,.05,black);
  for(const s of [-1,1])for(const a of [-1,1])
    box(x+s*1.03,.89,z+a*.345,.03,.96,.03,black);
  solid(x,z,2.1,.75,1.4);
  for(let i=0;i<=3;i++){
    const h=.42+i*.312;
    box(x,h,z,2.1,.033,.73,black);
    box(x,h-.028,z+.233,2,.011,.035,0xffefc7,2.6);
    if(i===3)continue;
    for(let j=0;j<5;j++) {
      const a=x-.79+j*.396, b=z+.071*Math.sin(i+j);
      drum(a,h+.033,b,.341,.021,.341,white,.24);
      const cream=[0xe8a575,0x683629,0xf4ddaa,0xd38792,0xb7b75e][(i+j)%5];
      drum(a,h+.066,b,.278,.047,.278,0xaf703c,.16);
      drum(a,h+.131,b,.282,.088,.282,cream,.21);
      drum(a,h+.183,b,.283,.022,.283,j%2?0x5c2e1e:0xffe7d4,.14);
      for(let f=0;f<7;f++){
        const dx=.098*Math.sin(f*.897),dz=.098*Math.cos(f*.897);
        oval(a+dx,h+.214,b+dz,.052,.054,.052,(j+i)%2?0xb02c40:0x492539,.16);
      }
      box(a+.054,h+.058,z+.31,.126,.071,.008,lime,.11,[-.34,0,0]);
      box(a+.054,h+.063,z+.315,.078,.008,.01,black,0,[-.34,0,0]);
    }
  }
}

// Bottles sit on individually lit recessed shelves. The varied widths and
// staggered tops are visible in the café's own gallery (epeecafe.cz, 01).
function bottles(k) {
  const {box,drum,arch,oval}=k;
  for(const [x,w,count,rows] of [[1.03,.96,6,3],[2.25,1.25,6,3],[3.32,.56,2,2],[4.15,.84,4,3],[5.01,.59,3,2]]) {
    const low=.968, top=2.595;
    box(x,1.784,-7.568,w,1.67,.05,0xd1ae81,.12);
    arch(x,-7.436,w,2.24,.337,2.695,.204,lime);
    for(const i of [-1,1])box(x+i*(w/2+.033),1.8,-7.436,.074,1.8,.21,lime);
    for(let j=0;j<rows;j++){
      const y=low+j*(top-low-.18)/rows;
      box(x,y,-7.41,w,.057,.342,wood);
      box(x,y+.041,-7.502,w,.027,.073,0xffdb94,2.75);
      for(let i=0;i<count;i++){
        const a=x+w*((i+.5)/count-.5), b=-7.367+.047*Math.sin(i*7+x);
        const t=Math.floor((j*7+i*2+x*7)),h=.19+.059*Math.cos(t);
        const glass=[0x462e20,0xca7732,0x486736,0x983f26,0x51332e,0xbeb99e,0x7b3222][t%7];
        drum(a,y+.033+.5*h,b,.087,h,.087,glass,.17);
        oval(a,y+.033+h,b,.087,.067,.087,glass,.13);
        drum(a,y+.083+h,b,.036,.089,.036,glass,.15);
        drum(a,y+.133+h,b,.039,.037,.039,t%3?brass:black);
        drum(a,y+.024+.5*h,b,.091,.085,.091,t%4?white:black,.16);
        box(a,y+.032+.5*h,b+.046,.042,.019,.005,glass);
      }
    }
  }
}

export function bar(k) {
  const {box,drum,arch,solid,rod}=k;
  // Left-hand cocktail bar and its return, under a wide plaster arch.
  box(2.98,1.3,-7.72,4.94,2.8,.216,lime);
  solid(2.98,-7.72,4.94,.216,2.7);
  box(2.95,.49,-7.153,4.82,.94,.68,walnut);
  box(2.95,.951,-7.153,4.85,.061,.705,wood,0,0,1);
  solid(2.95,-7.153,4.85,.7,1);
  bottles(k);
  // Open steel rack with upside-down stemware and a half-height service gate.
  box(5.33,.51,-6.26,.085,.846,1.155,walnut);
  box(5.33,.946,-6.26,.096,.037,1.155,wood);
  solid(5.33,-6.26,.09,1.155,.96);
  for(const z of [-5.59,-6.85])for(const x of [.61,1.03])
    box(x,1.773,z,.022,1.51,.023,black);
  for(const y of [1.13,1.56,2,2.45]){
    box(.82,y,-6.22,.459,.021,1.29,black);
    if(y===2.45)continue;
    for(let i=0;i<6;i++) {
      const z=-5.7-i*.207;
      drum(.93,y+.093,z,.105,.156,.105,0xc0bda6,.08);
      drum(.93,y+.21,z,.016,.093,.016,white);
      drum(.93,y+.259,z,.096,.01,.096,white);
    }
  }
  arch(3.127,-4.973,4.757,1.71,.872,2.69,.351,lime);
  for(const x of [.63,5.625]){
    box(x,1.35,-4.973,.259,2.7,.351,lime);
    solid(x,-4.973,.259,.351,2.7);
  }
  for(const [x,z,w,d] of [[3.06,-5.385,4.62,.615],[1.16,-6.23,.8,1.3]]){
    box(x,.506,z,w,.92,d,walnut,0,0,3);
    box(x,.993,z,w+.096,.067,d+.099,wood,0,0,1);
    box(x,.077,z,w-.025,.083,d-.018,brass);
    solid(x,z,w,d,1.03);
  }
  machine(k,1.945,1.033,-5.38);
  for(const x of [2.83,3.8,4.77]) {
    const z=-4.678;
    drum(x,.026,z,.393,.04,.393,0x755338);
    drum(x,.369,z,.046,.68,.046,brass);
    drum(x,.723,z,.431,.073,.416,wood);
    for(let i=-3;i<=3;i++) {
      const a=i*.305;
      box(x+.2*Math.sin(a),.857,z+.2*Math.cos(a),.069,.224,.029,wood,0,a,1);
    }
    solid(x,z,.4,.406,.936);
    shade(k,x,2.022,-5.44,x===3.8 ? .285 : .34);
  }
  rod([2.62,.29,-4.986],[5.29,.29,-4.986],.029,brass);
  for(const x of [3.4,4.75])cup(k,x,1.028,-5.231);
  for(const x of [4.1,4.235,4.37])drum(x,1.137,-5.518,.088,.222,.088,metal);
  // Patisserie, espresso counter and round backlit wall mark.
  box(9,1.34,-8.334,3.8,2.7,.24,lime);
  solid(9,-8.334,3.8,.24,2.7);
  box(8.993,.491,-7.92,3.78,.961,.614,walnut);
  box(8.993,.975,-7.92,3.78,.055,.67,wood,0,0,1);
  solid(8.993,-7.92,3.78,.66,1);
  casework(k,9.79,-6.58);
  box(7.927,.5,-6.58,1.62,.973,.727,walnut,0,0,3);
  box(7.927,1.013,-6.58,1.64,.068,.756,wood,0,0,1);
  solid(7.927,-6.58,1.62,.727,1.04);
  box(7.61,1.218,-6.47,.412,.267,.036,black,0,[-.25,0,0]);
  box(7.61,1.218,-6.45,.363,.224,.012,0x26373e,.22,[-.25,0,0]);
  for(let i=0;i<4;i++){
    const h=(i-1.5)*.043;
    box(7.567,1.218+h,-6.44-h*.255,.193,.008,.003,0xbce0d4,.28);
    box(7.73,1.218+h,-6.44-h*.255,.072,.022,.003,0xce9052,.18);
  }
  drum(7.61,1.117,-6.47,.051,.172,.051,metal);
  cup(k,8.35,1.052,-6.4);
  drum(9,1.942,-8.16,1.173,.03,1.173,0xffdfa1,2.03,[Math.PI/2,0,0]);
  drum(9,1.942,-8.11,1.11,.079,1.11,0xdfc7a6,.05,[Math.PI/2,0,0]);
  for(const x of [7.82,10.18])shade(k,x,2.112,-6.56,.317);
  for(const z of [-5.91,-8.82]) plant(k,12.129,.02,z,1.68);
  plant(k,5.18,.01,-8.14,1.62);
  arch(11.822,-6.674,1.835,1.5,1.017,2.69,.195,lime);
}
