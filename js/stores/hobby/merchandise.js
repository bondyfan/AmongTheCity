import { oak, steel, lamp } from '../mcdonalds/materials.js';

const dark = 0x1e2b35, iron = 0xa2adb5, gold = 0xffc225, red = 0xec4322, teal = 0x00a29c;
const body = [gold, red, teal], wood = [0xe3aa64, 0xfee1a4, 0xc98e55];

// A 3.6 m pallet bay. Full pallets above, open stock at eye level.
export function bay({ box, cyl }, dept, h, variant, frame) {
  for (const x of [-.76,.76]) {
    box(x,h/2,1.73,.11,h,.12,frame);
    box(x,h/2,-1.76,.11,h,.07,frame);
    box(x,.24,1.73,.14,.48,.15,gold);
  }
  for (const y of [.18,1.1,2.1,h-.99]) {
    box(0,y,0,1.54,.095,3.54,iron,steel);
    for (const x of [-.78,.78]) {
      box(x,y,0,.07,.155,3.58,0xff7218);
      box(x*1.05,y,.83,.016,.112,.44,0xfff0a2);
    }
  }
  for (const a of [-.88,.88]) {
    box(0,h-.87,a,1.45,.14,1.54,0xaa7c49,oak);
    box(0,h-.45,a,1.34,.72,1.44,variant===1?0xb59169:0xd9bf99);
    for (const s of [-1,1]) box(0,h-.45,a+s*.45,1.36,.74,.05,0x354c56);
    box(0,h-.42,a,1.37,.23,.36,0xf4f3e8);
  }
  if (dept === 'timber') {
    for (let i=0;i<9;i++) box(0,.35+Math.floor(i/3)*.95+i%3*.22,0,1.45,.20,3.35,wood[i%3],oak);
  } else if (dept === 'masonry') {
    for (const a of [-.87,.87]) for (const y of [.62,1.58,2.58])
      box(0,y,a,1.42,.77,1.66,variant===1?0xc1b7a4:0xd17750,3);
  } else {
    for (let i=0;i<4;i++) {
      const a = i*.86-1.29;
      for (const y of [.6,1.55,2.53]) {
        if (dept === 'paint') {
          for (const x of [-.39,.39]) {
            cyl(x,y,a,.66,.68,.66,0xe3e6e9);
            cyl(x,y,a,.67,.3,.67,body[(i+variant)%3]);
            cyl(x,y+.35,a,.7,.055,.7,dark);
          }
        } else {
          const garden = dept === 'garden';
          box(0,y,a,1.42,.67,.8,garden ? 0x548129 : dark);
          box(0,y+.045,a,1.45,.29,.8,garden ? 0xb9d466 : body[(variant+i)%3]);
          box(0,y-.18,a,1.46,.06,.47,0xf1f1e7);
          box(0,y+.06,a-.22,1.47,.18,.18,garden ? 0x385921 : dark);
          box(0,y+.092,a+.11,1.47,.042,.32,garden ? 0x385921 : 0xfbf6e8);
          box(0,y+.01,a+.06,1.47,.027,.22,garden ? 0x385921 : 0xfbf6e8);
        }
      }
    }
  }
}

// Display models stand proud of the end panels so the departments also
// read by silhouette from the cross aisle.
export function endcap({ box, cyl, pot, leaf, hoop }, dept, variant) {
  box(0,1.49,0,1.54,2.96,.09,0x303d48);
  for (const y of [.14,1.03,1.96,2.94]) box(0,y,-.235,1.56,.075,.52,0xc0c6c7,steel);
  for (let j=0;j<3;j++) {
    const y = [.18,1.07,2][j], c = body[(j+variant)%3];
    if (dept === 'tools') {
      for (const x of [-.39,.39]) {
        box(x,y+.075,-.26,.32,.15,.25,dark);
        box(x,y+.14,-.26,.34,.065,.26,c);
        box(x+.035,y+.34,-.26,.13,.4,.15,dark,0,-.17);
        box(x+.11,y+.46,-.26,.11,.08,.08,red);
        box(x,y+.57,-.26,.4,.25,.21,c);
        box(x-.17,y+.57,-.26,.1,.23,.23,dark);
        for (let i=0;i<3;i++) box(x-.09+i*.04,y+.6,-.373,.017,.087,.01,dark);
        cyl(x+.25,y+.57,-.26,.14,.16,.14,dark,0,Math.PI/2);
        cyl(x+.37,y+.57,-.26,.045,.12,.045,iron,steel,Math.PI/2);
      }
    } else if (dept === 'garden') {
      for (const x of [-.45,0,.45]) {
        pot(x,y+.14,-.245,.34,.28,.34,0xb85a35);
        cyl(x,y+.26,-.245,.37,.075,.37,0xe0814f);
        for (let k=-1;k<=1;k++) leaf(x+.105*k,y+.44,-.25,.17,k?.42:.62,.2,k?0x64ab35:0x267740,0,-k*.63);
      }
    } else if (dept === 'timber') {
      for (let i=0;i<5;i++) box(0,y+.075+i*.145,-.245,1.47,.13,.38,wood[i%3],oak);
    } else if (dept === 'masonry') {
      for (const x of [-.37,.37]) for (let i=0;i<3;i++) {
        box(x,y+.14+.26*i,-.235,.68,.24,.39,0xd46639);
        for (const k of [-1,0,1]) box(x+k*.19,y+.14+.26*i,-.436,.115,.12,.025,0x84311d);
      }
    } else for (const x of [-.46,0,.46]) {
      cyl(x,y+.24,-.25,.4,.46,.4,0xf5f2e7);
      cyl(x,y+.23,-.25,.409,.22,.409,c);
      cyl(x,y+.475,-.25,.43,.045,.43,iron,steel);
      hoop(x,y+.47,-.25,.42,.46,.1,iron,steel);
    }
  }
}

export function display({ box, hoop, cyl }, brand) {
  box(0,1.25,0,2.6,2.42,.18,dark);
  box(0,.12,0,2.65,.24,1.19,brand);
  for (const x of [-1.25,1.25]) box(x,1.31,0,.09,2.3,.96,brand);
  for (const y of [.24,.92,1.60,2.33]) {
    box(0,y,0,2.44,.07,1.12,iron,steel);
    box(0,y,-.568,2.46,.086,.04,0xffc322);
    if (y>2) break;
    for (let i=-2;i<=2;i++) {
      const x = i*.46;
      box(x,y+.315,-.18,.426,.555,.102,0xf5eed8);
      box(x,y+.536,-.237,.425,.113,.025,brand);
      // Coiled webbing, steel ratchet, black handle and brass spindle.
      hoop(x,y+.254,-.30,.365,.365,.85,0xff5d0c);
      hoop(x,y+.254,-.30,.247,.247,.78,0xffa01b);
      for (const s of [-1,1]) box(x+s*.047,y+.256,-.385,.018,.26,.055,iron,steel,.31);
      cyl(x,y+.209,-.409,.065,.177,.065,gold,steel,Math.PI/2+.31);
      box(x-.034,y+.37,-.405,.16,.047,.061,0x172125,0,.31);
    }
    box(0,y+.31,.33,2.32,.53,.42,0xba8145);
    for (const x of [-.94,-.47,0,.47,.94]) box(x,y+.31,.55,.41,.42,.035,0xf16a17);
  }
  box(0,2.302,-.495,2.34,.027,.064,0xffebb2,lamp);
}

export function checkout({ box, cyl }, brand, accent) {
  box(0,.485,0,2.53,.97,1.01,brand);
  box(0,.12,0,2.58,.22,1.06,0x293440);
  box(0,.995,0,2.6,.096,1.12,iron,steel);
  box(-.43,1.05,0,1.44,.026,.87,dark);
  for (const a of [-.44,.44]) box(-.43,1.085,a,1.55,.09,.04,accent);
  cyl(.76,1.27,0,.076,.52,.076,iron,steel);
  box(.76,1.5,0,.69,.45,.12,dark);
  box(.76,1.5,.063,.61,.37,.008,0x9bfadd,lamp);
  box(.28,1.12,.28,.23,.16,.31,dark);
  box(.28,1.21,.28,.17,.025,.23,0x3caca3);
  box(-.06,1.08,-.09,.32,.038,.4,0x191e21);
  box(-.06,1.103,-.09,.27,.012,.02,red,lamp);
}
