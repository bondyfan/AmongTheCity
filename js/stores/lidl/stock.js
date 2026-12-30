import { Geo, FITTINGS } from '../fixgeo.js';

const black=0x27292c, steel=0x9ca5ab, red=0xd9101c, white=0xe6e6e2, blue=0x06539b, sun=0xffdb14;
const full=[0,0,1,1];

// The shared 8x8 goods sheet still supplies the stock faces. Recess them
// behind the price rails and expose cartons on the endcaps.
// All modules fit within the collision envelope of the original fitting.
function shelf() {
  const g=new Geo().box(-.65,.65,0,.14,-.47,.47,black)
    .box(-.65,.65,.14,1.835,-.415,.415,black,{f:full,b:full,l:full,r:full},'t');
  for(let i=1;i<5;i++) {
    const y=.14+i*.342;
    g.box(-.65,.65,y,y+.018,-.452,.452,white,null,'lrt');
  }
  g.box(-.65,.65,1.835,1.85,-.44,.44,black,null,'lr');
  return g;
}

function cage() {
  const g=new Geo().box(-.65,.65,.05,.22,-.53,.53,black)
    .box(-.64,.64,.22,.71,-.51,.51,0x585860,{f:full,b:full,t:full,l:full,r:full});
  for(const z of [-.54,.54]) {
    g.box(-.65,.65,.67,.78,z-.01,z+.01,red);
    for(let i=0;i<7;i++) {
      const x=-.625+i*.205;
      g.box(x,x+.016,.21,.67,z-.009,z+.009,steel,null,z<0?'ftlr':'btlr');
    }
    for(const y of [.36,.52]) g.box(-.65,.65,y,y+.013,z-.008,z+.008,steel,null,'tlr');
  }
  for(let i=0;i<3;i++) {
    const x=-.62+.42*i;
    g.box(x,x+.37,.71,.83+.04*i,-.37,.37,[blue,0x1d6850,0x913425][i]);
    g.box(x+.05,x+.22,.83+.04*i,.836+.04*i,-.28,.22,white,null,'fblr');
  }
  return g;
}

function produce() {
  const g=FITTINGS.produce();
  g.box(-.602,.602,.025,.51,-.502,.502,black);
  for(let j=0;j<3;j++) {
    const y=.09+.135*j;
    g.box(-.607,.607,y,y+.103,-.507,.507,0x936a43,null,'t');
  }
  for(let i=0;i<3;i++) {
    const x=-.59+i*.58;
    g.box(x-.01,x+.02,.56,.67,.46,.5,0x213b25);
    g.box(x-.01,x+.02,.91,1,-.5,-.455,0x213b25);
  }
  g.box(-.6,.6,.53,.638,.468,.501,0x263e2b);
  g.box(-.6,.6,.94,1.01,-.5,-.45,0x263e2b);
  return g;
}

const make={
  gondola:shelf, bins:cage, produce,
  // The vertical payment screen is part of the room batch. Leave the
  // generic sloping screen out of the scan bed so the two never intersect.
  self:()=>new Geo().box(-.3,.3,0,1.02,-.26,.24,black)
    .box(.3,.9,0,.62,-.26,.24,steel)
    .box(.3,.9,.585,.645,-.26,.24,black)
    .box(-.022,.022,1.02,1.95,-.24,-.2,steel)
    .box(-.1,.1,1.95,2.1,-.3,-.14,0x35d05a),
  chiller() {
    const g=FITTINGS.chiller();
    for(const x of [-.626,0,.626]) g.box(x-.017,x+.017,.24,1.9,.38,.406,black);
    for(const x of [-.05,.05]) g.box(x-.015,x+.015,.85,1.33,.4,.45,steel);
    return g.box(-.65,.65,1.84,1.9,.38,.415,white).box(-.65,.65,.11,.25,.36,.395,black);
  },
  freezer:()=>new Geo().box(-.65,.65,0,.1,-.46,.46,black)
    .box(-.65,.65,.1,.88,-.471,.471,white,{t:full})
    .box(-.65,.65,.53,.83,-.48,.48,red,null,'t')
    .box(-.65,.65,.84,.88,-.48,.48,steel,null,'t'),
  baskets:()=>{
    const g=new Geo().box(-.23,.23,.04,.74,-.155,.155,blue);
    for(let i=0;i<9;i++) g.box(-.24,.24,.1+i*.08,.125+i*.08,-.17,.17,0x196ab4);
    return g.box(-.235,.235,.75,.784,-.168,.168,sun);
  },
};
export function lidlModule(type) {
  return make[type]?.().build();
}
