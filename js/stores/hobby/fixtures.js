import { oak, steel, lamp } from '../mcdonalds/materials.js';
import { bay, endcap, display, checkout } from './merchandise.js';
import { fittings } from './geometry.js';
import { boards } from './boards.js';

export function hobbyFixtures(site, layout, group, lighting) {
  const { instance, finish } = fittings(site, layout, group, lighting);
  const { desk, display: stand, middle, back, lo, hi } = layout;
  const { bg, rule } = site.chain.sign;
  const fl = site.floor + .03, roof = site.hF - .78 - fl;
  const shotBoxes = [];
  for (const f of layout.fixtures) {
    const { a, b, d, h } = f;
    const [x,z] = layout.room.at(a,b);
    shotBoxes.push({ kind:'prop', x, z, y:group.matrix.elements[13]+fl+h/2,
      hx:f.w/2, hy:h/2, hz:d/2, yaw:Math.atan2(site.nx,site.nz) });
    if (f.kind === 'straps') instance('popruhy', kit => display(kit,bg), b,a);
    if (f.kind === 'desk') instance('pokladna', kit => checkout(kit,bg,rule), b,a);
    if (f.kind === 'core') instance('zázemí'+a, ({box}) => box(0,h/2,0,f.w,h,d,0xcacccd), b,a);
    if (f.kind === 'island') instance('palety', ({box}) => {
      for (let j = 0; j < 5; j++) box(0,.12+j*.23,0,2.4,.205,d,0xe9b379,oak);
      for (const i of [-1,1]) box(0,.57,i*1.17,2.415,1.15,.08,0x307269);
    },b,a);
    if (f.kind !== 'rack') continue;
    const front = a-d/2, cap = f.first ? .65 : 0;
    const count = Math.max(1,Math.round((d-cap)/3.6)), pitch = (d-cap)/count;
    for (let i=0;i<count;i++) {
      const v = (f.variant+i)%3;
      instance(f.dept+v, kit => bay(kit,f.dept,h,v,bg), b,front+cap+(i+.5)*pitch,pitch/3.6);
    }
    if (f.first) instance('čelo '+f.dept, kit => endcap(kit,f.dept,f.variant),b,front+.525);
  }

  instance('konstrukce', ({box}) => {
    const dark = 0x273b4d;
    function hang(x,y,a,w,h,d) {
      box(x,y,a,w+.04,h+.04,d,dark);
      for (const s of [-1,1]) box(x+s*w*.34,(roof+y)/2,a,.026,roof-y,.026,dark,steel);
    }
    hang(desk.b,2.77,desk.a,2.92,.73,.11);
    hang(stand.b,3,stand.a,3.6,.9,.16);
    hang(middle,3.15,.78,3.1,.775,.12);
    for (const f of layout.rows) if (f.first) hang(f.b,3.54,f.a-f.d/2+.03,3.34,.835,.125);
    for (const s of [-1,1]) {
      box(middle+s*1.54,.014,stand.a/2,.095,.018,stand.a,0xffbb1d);
      for (let a=2;a<stand.a-2;a+=2.2)
        box(middle+s*.18,.022,a,.45,.012,.09,0xffbd19,0,0,0,-s*.59);
    }
    // Suspended rows of luminaires below the steel roof trusses.
    for (let a=3;a<back;a+=7) {
      box((hi+lo)/2,roof-.23,a,hi-lo,.36,.19,0x5a6b75,steel);
      box((hi+lo)/2,roof-.42,a,hi-lo,.045,.32,0x7d8c95,steel);
      for (let b=lo+2;b<hi-2;b+=5.5) {
        box(b,roof-.5,a,3.3,.16,.4,0x959b9e,steel);
        box(b,roof-.593,a,3.23,.035,.34,0xfff9ea,lamp);
      }
    }
  },0,0);
  const removeSolids = finish(), removeBoards = boards(site,layout,group,lighting);
  return { colliders: layout.colliders, shotBoxes, dispose() { removeBoards(); removeSolids(); } };
}
