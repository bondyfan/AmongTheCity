import { Geo,FITTINGS } from '../fixgeo.js';

// Same axes and footprint as the shared collision proxies, one instanced
// geometry per family. Raised shelf lips catch light even at a grazing angle.
export function albertFixture(t) {
  const edge=0x323331, trim=0x646865, crate=0x195039;
  if(t==='gondola') {
    const g=FITTINGS.gondola();
    for(let i=0;i<5;i++) {
      const h=.14+i*.342;
      for(const d of [-1,1]) {
        const z=d*.465;
        g.quad([-.65*d,h,z],[.65*d,h,z],[.65*d,h+.015,z],[-.65*d,h+.015,z],[0,0,d],edge);
        g.quad([-.65*d,h+.015,d*.466],[.65*d,h+.015,d*.466],[.65*d,h+.015,d*.45],[-.65*d,h+.015,d*.45],[0,1,0],trim);
      }
    }
    return g.box(-.65,.65,1.85,1.884,-.47,.47,edge).build();
  }
  if(t==='chiller') {
    const g=FITTINGS.chiller().box(-.65,.65,1.9,2.104,.458,.49,edge);
    for(const x of [-.633,0,.633])g.box(x-.015,x+.015,.25,1.91,.384,.415,edge);
    for(const x of [-.05,.05])g.box(x-.012,x+.012,.72,1.35,.405,.447,trim);
    return g.box(-.646,.646,1.86,1.899,.385,.43,0xf5ffff).build();
  }
  if(t==='baskets') {
    const g=new Geo().box(-.24,.24,0,.76,-.17,.17,0x174d42);
    for(let i=0;i<12;i++)g.box(-.24,.24,.05+i*.061,.079+i*.061,-.174,.174,0x65a238);
    return g.box(-.22,.22,.756,.804,-.04,.04,edge).build();
  }
  if(t==='produce') {
    const g=new Geo().box(-.58,.58,0,.66,-.469,.469,edge);
    for(let i=0;i<4;i++)g.box(-.59,.59,.077+i*.146,.211+i*.146,-.478,.478,
      [0xba875d,0xc7956c,0xddb489,0xc89562][i]);
    for(let row=0;row<2;row++) {
      const z=row?-.245:.245,h=.65+row*.19;
      g.box(-.59,.59,.657,h+.06,z-.24,z+.24,edge);
      for(const x of [-.296,.296]) {
        g.box(x-.288,x+.288,h+.05,h+.18,z-.237,z+.237,crate);
        g.box(x-.288,x+.288,h+.166,h+.199,z-.24,z+.24,0x337350);
        g.box(x-.263,x+.263,h+.198,h+.2,z-.213,z+.213,0x152818);
      }
    }
    return g.build();
  }
  if(t==='gate')return new Geo()
    .box(-.07,.07,0,1.08,-.08,.08,trim)
    .box(-.086,.086,.89,1.075,-.11,.1,edge)
    .box(-.061,.061,.936,1.024,.1,.116,0x8dd753).build();
  return null;
}
