// The south projection has its own stonework and painted soffit. Depth is
// measured from the front of the rectangular pier, the astronomical dial
// directly above the calendar in a continuous pair of clustered jambs.
import { K } from './landmarkskit.js';
import { rect } from './landmarks-parts.js';
import { TAU, dialTools } from './tower-dial.js';
import { astroDial, calendarDial } from './orloj-dials.js';
import { orlojFigures } from './orloj-figures.js';

const shadow = 0x453731, warm = 0x9c8066, light = 0xcbb091, oak = 0x33231f;
const stone = 0x856d58, gold = 0xe7b655;

function surround(S,y,r,steps) {
  const d = dialTools(S,y,1);
  d.turn([0,0],[[r-.04,.085],[r,.217,shadow],[r+.04,.288,light],[r+.076,.218,warm],
    [r+.19,.206,shadow],[r+.226,.336,warm],[r+.27,.368,light],
    [r+.299,.24,stone],[r+.314,.011,shadow]],steps,K.stone);
  // A carved wreath with opposed pointed leaves in the hollow of the ring.
  const k = S.k;
  for(let i=0; i<steps; i++) {
    const a=TAU*i/steps;
    const p=(w,h,v)=>S.P(Math.sin(a)*(r+h)+Math.cos(a)*w,v,y+Math.cos(a)*(r+h)-Math.sin(a)*w);
    for(const sign of [-1,1]) {
      const foot=p(-.104,.126,.216), tip=p(.092,.127+sign*.063,.25), ridge=p(.012,.134+sign*.023,.313);
      k.set(sign===1 ? warm : stone,K.stone);
      k.tri(foot,ridge,tip,S.nx,0,S.nz);
      k.set(i%3 ? 0x725744 : 0xb59878,K.stone);
      k.tri(foot,p(-.034,.13+sign*.067,.23),ridge,S.nx,0,S.nz);
    }
  }
}

function jamb(S,side) {
  const k=S.k, W=S.sub(side*2.75,0);
  k.set(stone,K.stone);
  W.box(-.61,.61,0,.137,2.48,11.38);
  for(const sign of [-1,1]){
    const x=sign*.33;
    k.set(shadow,K.stone);
    W.slab(rect(x-.272,2.54,x+.272,11.21),.11,.153);
    k.set(0x655241,K.stone);
    W.slab([[x-.24,9],[x+.24,9],[x+.24,10.76],[x,11.2],[x-.24,10.76]],.15,.202);
    for(const [lo,hi] of [[2.55,3.54],[5.41,6.51],[6.79,9.13],[10.98,11.33]]) {
      const [a,b]=W.xz(x,.242);
      k.set(warm,K.stone);
      k.lathe(a,b,[[.17,lo],[.143,hi-.166],[.231,hi-.047],[.219,hi]],6);
      k.set(light,K.stone);
      k.lathe(a,b,[[.168,lo],[.186,lo+.058],[.153,lo+.118]],6);
    }
    const [a,b]=W.xz(x,.376);
    k.set(warm,K.stone);
    k.lathe(a,b,[[.284,10.982],[.279,11.147],[.171,11.34],[.123,11.72],[0,12.407]],7);
    for (const j of [-1,1]){
      const [x0,z0]=W.xz(x+j*.197,.48);
      k.set(light,K.stone);
      k.lathe(x0,z0,[[.054,11.018],[.067,11.342],[0,11.741]],5);
    }
  }
  for(const [x,hi] of [[0,14.61],[side*.64,15.07]]){
    const [a,b]=W.xz(x,.221);
    k.set(warm,K.stone);
    k.lathe(a,b,[[.117,2.54],[.098,hi-.94],[.164,hi-.83],[.133,hi-.73],[0,hi]],7);
    k.set(light,K.stone);
    for(const y of [5.72,7.17,10.81,12.19]) k.lathe(a,b,[[.123,y],[.179,y+.072],[.115,y+.17]],6);
  }
  // Returns beneath the walk.
  const [a,b]=W.xz(0,.388);
  k.set(stone,K.stone);
  k.lathe(a,b,[[.114,5.673],[.265,6.139],[.336,6.22],[.298,6.32],[.477,6.54]],8);
}

function apostles(S) {
  const k=S.k;
  for (const x of [-1.038,1.038]) {
    const W=S.sub(x,0);
    // Recesses cut in the wall above the shelf in buildOrloj.
    k.set(warm,K.stone);
    for (const s of [-1,1]) W.box(s*.48-.057,s*.48+.057,-.04,.08,12.12,13.61);
    for (const y of [12.057,13.511]) W.box(-.55,.55,-.03,.115,y,y+.12);
    for (let j=0;j<5;j++) for(let i=0;i<4;i++){
      const left = -.428+.214*i, low=12.18+.265*j;
      const col=[0x243b59,0x6991be,0x9cb4c4,0x38557c][(i+j*3)%4];
      k.set(col,K.metal);
      W.face('f',left+.009,left+.208,-.139,-.139,low+.011,low+.261);
      if ((i+j)%2===0) {
        k.set(0xccd0c3,K.metal);
        W.face('f',left+.09,left+.122,-.112,-.112,low+.023,low+.246);
        W.face('f',left+.025,left+.187,-.109,-.109,low+.131,low+.171);
      }
    }
  }
  k.set(oak,K.wood);
  S.slab([[-.31,13.864],[.31,13.864],[.31,14.46],[0,14.749],[-.31,14.46]],-.02,.041);
  // Cockerel in the little recess, facing the square to the right.
  k.set(gold,K.metal);
  S.slab([[-.069,13.889],[.078,13.889],[.025,13.992],[.122,14.101],[.113,14.27],
    [.231,14.312],[.139,14.363],[.081,14.444],[.012,14.332],[-.024,14.216],
    [-.165,14.332],[-.226,14.291],[-.16,14.123],[-.082,14.059],[-.025,14.012]],.055,.186);
  k.lathe(...S.xz(-.016,.138),[[0,14.014],[.12,14.153],[0,14.268]],7);
}

function canopy(S) {
  const k=S.k;
  const section = [[0,16.897,16.51],[.44,16.551,16.202],[1.113,16.25,15.938],
    [1.515,15.876,15.46],[1.901,15.28,14.57],[2.127,14.915,14.34],[2.641,14.519,14.34],[3.725,13.996,13.723]];
  for(const sign of [-1,1]) {
    for(let i=1;i<section.length;i++){
      const [x,y,a]=section[i-1],[u,z,b]=section[i];
      const p=(x,y,v)=>S.P(x*sign,v,y);
      k.set(0xad977d,K.stone);
      k.quad(p(x,13.73,0),p(x,y,0),p(u,z,0),p(u,13.73,0),S.nx,0,S.nz);
      k.set(0x354565,K.metal);
      k.quad(p(x,a,0),p(x,a,1.08),p(u,b,1.08),p(u,b,0),0,-1,0);
      k.set(0x538578,K.copper);
      k.quad(p(x,y+.103,-1.92),p(u,z+.103,-1.92),p(u,z-.062,1.13),p(x,y-.062,1.13),0,1,0);
      let A=p(x,a,1.08), B=p(u,b,1.08);
      for(const [t,depth,col] of [[.18,1.044,shadow],[.74,1.157,light],[1,1.13,warm]]) {
        const C=p(x,a+(y-.062-a)*t,depth), D=p(u,b+(z-.062-b)*t,depth);
        k.set(col,K.stone);
        k.quad(A,C,D,B,S.nx,0,S.nz);
        A=C; B=D;
      }
      k.set(gold,K.metal);
      for (let j=1;j<=3;j++) {
        const v=j*.282, m=(x+u)/2, h=(a+b)/2-.019, rise=.048*(b-a)/(u-x);
        k.quad(p(m,h,v-.054),p(m-.048,h-rise,v),p(m,h,v+.054),p(m+.048,h+rise,v),0,-1,0);
      }
      if(i===section.length-1) {
        const [nx,nz]=S.dir(sign,0);
        k.set(stone,K.stone);
        k.quad(p(u,b,1.13),p(u,z-.062,1.13),p(u,z+.103,-1.92),p(u,b,-1.92),nx,0,nz);
      }
      const [cx,cz]=S.xz(sign*x,1.04);
      if (x>0) {
        k.set(0x5e8975,K.copper);
        k.lathe(cx,cz,[[.051,y-.085],[.079,y+.096],[0,y+.24]],5);
      }
    }
  }
}

export function orlojStone(S) {
  const k=S.k;
  // Throat and weathering of each shelf project over the carvings below.
  for(const [y,w,v] of [[2.505,3.545,.446],[6.593,4.173,.821],[11.897,2.238,.614]]) {
    for(const [low,high,d,stone] of [[-.206,-.092,.68,shadow],[-.093,0,.91,warm],[0,.068,1,light]]) {
      k.set(stone,K.stone);
      S.box(-w,w,-.03,v*d,y+low,y+high,null,true,true);
    }
  }
  // Iron rail and the elevated maintenance door to the left of the dial.
  k.set(0x302a27,K.metal);
  S.box(-4.42,3.396,.752,.783,7.434,7.461,null,true,true);
  for(const x of [-4.39,-3.397,3.36]) S.box(x-.021,x+.021,.734,.799,6.59,7.505);
  k.set(0x625043,K.stone);
  S.box(-4.61,-3.44,-1.34,.174,6.606,9.731);
  k.set(0x3e3739,K.wood);
  S.slab(rect(-4.461,6.65,-3.562,9.51),.174,.2);
  k.set(0x302a27,K.metal);
  for(let i=0;i<5;i++) {
    const x=-4.395+i*.19;
    S.box(x-.017,x+.017,.204,.234,6.657,9.49);
  }
  k.set(warm,K.stone);
  S.box(-4.745,-3.382,-1.412,.356,9.614,9.821,null,true,true);
  S.box(-4.715,-3.444,-1.406,.835,6.493,6.653,null,true,true);
  for(const s of [-1,1]) jamb(S,s);
  const a=1.974, b=1.633;
  surround(S,9.1,a,64);
  surround(S,4.571,b,56);
  astroDial(S,9.1,a);
  calendarDial(S,4.571,b);
  apostles(S);
  orlojFigures(S);
  canopy(S);
}
