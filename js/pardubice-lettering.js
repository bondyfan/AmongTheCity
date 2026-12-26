import { K } from './landmarkskit.js';
import { circle } from './landmarks-parts.js';

// Centre-lines of the two runs of channel letters on the edge of the canopy.
// Each pair of digits is a point in an eight-unit cap height, from the baseline.
const loop = '03 14 44 53 51 40 10 01 03';
const bowl = '00 08 58 67 65 54 04';
const letters = {
  P: bowl, A: '00 38 60/13 53', R: bowl + '/34 60',
  D: '00 08 48 67 61 40 00', U: '08 01 10 50 61 68',
  B: bowl + '/54 63 61 50 00', I: '00 08',
  C: '67 58 18 07 01 10 50 61', E: '60 00 08 68/04 54',
  h: '00 08/03 14 44 53 50', l: '08 00', a: loop + '/54 50',
  v: '04 30 64', n: '00 04/03 14 44 53 50', í: '00 04/06 28',
  á: loop + '/54 50/26 48', d: loop + '/58 50',
  r: '00 04/03 14 44', ž: '04 54 00 50/18 36 58',
};

function channel(kit, F, a, b, weight, depth) {
  const [u,y] = a, [v,z] = b;
  const scale = weight * .5 / Math.hypot(v-u,z-y);
  const x = (z-y)*scale, h = (u-v)*scale;
  const edge = [[u+x+h,y+h-x], [v+x-h,z+h+x], [v-x-h,z-h+x], [u-x+h,y-h-x]];
  F.slab(edge, 0, depth);
}

export function stationName(kit, frame) {
  // Narrow uprights stop behind the rails so the name stays open to the sky.
  kit.set(0x424449,K.metal);
  for (const y of [.12,.76]) frame.box(-12.2,12.2,-.18,-.12,y,y+.03);
  for (let x=-12; x<=12; x+=3) {
    frame.box(x-.034,x+.034,-.2,-.14,0,.91);
    frame.slab([[-.95,0],[-.87,0],[-.15,.85],[-.15,.94]],x-.025,x+.025,true);
  }
  kit.set(0x192c43,K.metal);
  kit.gl = .92;
  let left = -12;
  for (const ch of 'PARDUBICE hlavní nádraží') {
    if (ch === ' ') { left += .68; continue; }
    const cap = ch.toUpperCase() === ch;
    const w = cap ? .20 : .094, h = cap ? .173 : .103;
    let width = 0;
    for (const stroke of letters[ch].split('/')) {
      let prev;
      for (const pair of stroke.split(' ')) {
        const point = [left+w*Number(pair[0]), .19+h*Number(pair[1])];
        width = Math.max(width,point[0]-left);
        if (prev) channel(kit,frame,prev,point,cap ? .118 : .086, cap ? .12 : .08);
        prev = point;
      }
    }
    left += width + (cap ? .46 : .23);
  }
  kit.gl = 0;
}

// Individual white markers stand off the red tile. No continuous clock dial.
export function stationClock(kit, F) {
  // The discs sit flush against the cladding. Only the hands need depth.
  function disc(x,y,r,v) {
    const [nx,nz]=F.dir(0,1);
    const points=circle(x,y,r,12).map(([a,b])=>F.P(a,v,b));
    for(let i=2;i<points.length;i++) kit.tri(points[0],points[i-1],points[i],nx,0,nz);
  }
  const numerals=['012456','25','02346','02356','1235','01356','013456','025','0123456','012356'];
  function number(x,y,n) {
    const digits=String(n);
    for(let i=0;i<digits.length;i++) {
      const u=x+(i-(digits.length-1)/2)*.15;
      const segments=numerals[digits[i]];
      for(const [j,h] of [['0',.11],['3',0],['6',-.11]]) {
        if(segments.includes(j)) F.face('f',u-.061,u+.061,.07,.08,y+h-.017,y+h+.017);
      }
      for(const [j,a,h] of [['1',-.048,.055],['2',.048,.055],['4',-.048,-.055],['5',.048,-.055]]) {
        if(segments.includes(j)) F.face('f',u+a-.017,u+a+.017,.07,.087,y+h-.055,y+h+.055);
      }
    }
  }
  kit.set(0x22262c,K.metal);
  F.slab(circle(0,0,.2,12),0,.22);
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6, x=1.58*Math.sin(a), y=1.58*Math.cos(a);
    kit.set(0x292d32,K.metal);
    disc(x,y,.294,.04);
    kit.set(0xf4f1e7,K.metal);
    kit.gl=.8;
    disc(x,y,.23,.065);
    kit.set(0x363841,K.metal);
    number(x,y,i||12);
  }
  kit.set(0xe4e1d8,K.metal);
  kit.gl=.65;
  channel(kit,F,[-.18,-.09],[1.13,.57],.108,.24);
  channel(kit,F,[.19,-.12],[-.81,.51],.14,.28);
  kit.gl=0;
}
