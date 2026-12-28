import { sides } from './model.js';

const concrete=0xa69e90, edge=0xb9b1a3, joint=0x655f57, iron=0x535859;
const kerb=1.09;
const paint=[0x88847b,0x93928b,0x928e83,0x8e8d86,0x9b978c,0x909088];

function slab({matte,metal,at,shadow,mobile}) {
  // A continuous foundation below the verge. The grooves between the
  // separate stones expose the darker bedding rather than daylight.
  matte.box(1.33,-.253,kerb+.9,5.75,.46,1.79,joint);
  for (let i=0; i<6; i++) {
    const x=-1.07+i*.96;
    at(x,0,kerb+.085,0,()=>matte.form([
      [-.256,.955,.17,.008,joint],[-.012,.955,.17,.008,concrete],
      [0,.938,.145,.009,i%2 ? edge : concrete],
    ],1));
    matte.box(x,-.036,kerb+.991,.953,.072,1.626,paint[i]);
  }
  // Slotted iron channel with an inset bed and two transverse bars.
  at(-.012,0,1.355,0,()=>{
    matte.box(0,.002,0,.461,.005,.162,0x232526);
    for (let j=-8; j<=8; j++) metal.box(j*.026,.008,0,.012,.008,.148,iron);
    for (const s of sides) metal.box(0,.01,s*.071,.464,.01,.014,0x755446);
  });
  // Low backstop for the rolling bins with bolted flanges.
  for (const x of [-1.414,1.997,4.041]) {
    shadow(x,2.74,.133,.148,.77);
    at(x,0,2.74,0,()=>{
      metal.box(0,.011,0,.145,.022,.16,iron);
      metal.turn([[.02,.033,iron],[.712,.033,0x8b948b],[.721,.024,iron]],3);
      if (!mobile) for (const s of sides) for (const t of sides)
        metal.box(s*.053,.024,t*.057,.018,.012,.018,0xc0b7a5);
    });
  }
  for (const y of [.265,.681]) at(1.313,y,2.74,0,()=>{
    metal.turn([[-2.747,.03,iron],[2.747,.03,0x91968f]],3);
  },0,Math.PI/2);
}

// The tied neck gathers the large folds into a handful of narrow ones.
// The bottom ring is flattened by the weight of the contents.
function sack({plastic,matte,shadow,mobile},r) {
  const count=mobile ? 14 : 23;
  shadow(0,0,r*1.52,r*1.35,.94);
  let prev;
  for (const [y,w,dx] of [[0,.66,0],[.22,.96,-.05],[.83,1,.04],[1.36,.71,-.06],
    [1.71,.19,-.17],[1.81,.083,-.18],[1.97,.24,-.21]]) {
    const ring=[];
    for (let i=0; i<count; i++) {
      const a=i*2*Math.PI/count;
      const k=r*w*(1+.11*Math.cos(8*a+.6*y)+.053*Math.cos(3*a+1.3*y));
      ring.push([r*dx+k*Math.cos(a),r*y*(1+.037*Math.sin(a*4-y)),.81*k*Math.sin(a)]);
    }
    if (prev) {
      // Wind around the bag in the opposite order to the bin profiles.
      plastic.strip(y>1.8 ? 0x171b23 : 0x32353e,ring,prev,true);
    }
    prev=ring;
  }
  matte.box(-r*.18,r*1.784,0,r*.318,r*.081,r*.234,0x948364,-.17);
  for (const s of sides) plastic.box(-r*.16+s*.169*r,1.895*r,0,r*.113,r*.328,r*.13,0x272d36,-s*.7);
}

function can({metal,shadow,at}) {
  shadow(0,0,.062,.107,.78);
  at(0,.034,0,0,()=>{
    metal.turn([[-.063,.026,iron],[-.06,.029,0xc9c9b9],[-.053,.033,0xb44930],
      [-.012,.032,0xae3425],[.005,.028,0xddc69c],[.014,.033,0xd4c699],
      [.051,.033,0xa63622],[.06,.028,0xb56b40],[.064,.028,0xdad7c7]],4);
  },Math.PI/2);
  metal.disc(.012,.034,.065,.016,.018,0x29282a);
  metal.box(-.005,.034,.066,.013,.008,.003,0x989d99);
}

function weeds({matte,shadow,mobile}) {
  const ochre=[0xa1733c,0xc49b56,0x7d582b,0x976131];
  for (const [x,z] of [[-.595,1.266],[1.815,1.265],[3.247,1.367],[-1.458,2.203],[.37,2.587]]) {
    shadow(x,z,.103,.08,.56);
    for (let i=0; i<(mobile ? 5 : 10); i++) {
      const dx=.052*Math.sin(5.3*i), dz=.057*Math.cos(1.62*i);
      matte.face(i%2 ? 0x727537 : 0x9b903c,[x+dx*.5,.002,z+dz*.4],
        [x+dx*.5+.013,.002,z+dz*.4+.006],[x+dx,.041+.053*Math.cos(i)**2,z+dz]);
    }
  }
  for (let i=0; i<(mobile ? 9 : 22); i++) {
    const x=1.24+2.55*Math.cos(i*13.47), z=1.18+.37*Math.sin(i*31.61)**2;
    const a=ochre[i%4], w=.021+.012*Math.sin(5*i);
    matte.face(a,[x-w,.006,z],[x,.018,z+.009],[x+w,.009,z+.024],[x,.006,z-.007]);
  }
}

export function bay(art) {
  slab(art);
  art.at(-.592,0,1.446,.534,()=>sack(art,.196));
  art.at(3.82,0,1.65,-.821,()=>sack(art,.236));
  art.at(.541,0,1.336,-2.427,()=>can(art));
  // Creased and opened, with the printed side facing out.
  art.at(2.139,0,1.567,-2.46,()=>{
    const {matte,shadow}=art;
    shadow(0,0,.246,.21,.8);
    matte.box(0,.069,0,.228,.136,.142,0x685037);
    for (const s of sides) {
      matte.box(.114*s,.092,0,.006,.183,.156,0xaf7945);
      matte.box(0,.092,.075*s,.229,.183,.006,0xc69660);
      matte.box(.145*s,.231,0,.006,.122,.152,0xbd8b52,-.588*s);
    }
    matte.box(-.012,.104,.079,.124,.068,.003,0xcfc3a0);
    for (let i=0; i<4; i++) matte.box(-.031,.126-i*.011,.082,.062,.005,.002,0x615044);
  });
  weeds(art);
}
