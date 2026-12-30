import { kitchenKit } from '../mcdonalds/kit.js';
import { oak,steel,lamp,ribs } from '../mcdonalds/materials.js';
import { albertPrint } from './print.js';
import { marketStock } from './market.js';

const dark=0x202327,oakTint=0xd4a374,green=0x589435,warm=0xffe6bc;
const right=Math.PI/2;

// The two batches use the existing WebGPU shop materials, exposure, contact
// field and closing dimmer. All distances below are in layout coordinates.
export function albertRoom(site,layout,group,lighting,H) {
  const kit=kitchenKit(site,layout,group,lighting,albertPrint());
  const {box,cyl,panel}=kit;
  const {room:{W,D,from},lane:{c},fixtures,rows,tills,selfs}=layout;
  const hyper=site.chain.kind==='hyper';
  const clearStock=marketStock(site,layout,group,lighting,kit);
  const ceiling=Math.min(H-.19,hyper?4.65:4.08);
  const hang=(id,x,a,w,h,y,back=id)=>{
    box(x,y,a,w+.04,h+.04,.07,dark);
    panel(id,x,y,a-.039,w,h);
    panel(back,x,y,a+.039,w,h,Math.PI);
    for(const d of [-1,1])box(x+d*w*.35,(H+y+h*.5)/2,a,.017,H-y-h*.5,.017,dark);
  };

  // Inset vestibule, out of the sliding leaves' pockets. The top tracks
  // follow the *door*, even if a concavity moves the inscribed room back.
  const [aDoor,bDoor]=from(site.door.x,site.door.z);
  const trim=Math.min(2.03,site.front.len/2-.2);
  if(aDoor<.5 && bDoor>trim && W-bDoor>trim) {
    const length=Math.min(2.04,2.1-aDoor);
    box(bDoor,2.83,aDoor+length/2,2*trim,.2,length,dark);
    for(let i=0;i<11;i++)box(bDoor+(i-5)*trim*.174,2.688,aDoor+length/2,.083,.086,length,oakTint,oak);
    for(const d of [-1,1]) {
      box(bDoor+d*trim*.58,2.63,aDoor+length/2,.08,.034,length*.8,warm,lamp);
      // A jamb flush with each existing side of the opening.
      box(bDoor+d*(site.door.w/2+.065),1.34,aDoor+.21,.11,2.68,.11,dark);
    }
    const a=aDoor+length-.06;
    box(bDoor,2.59,a,trim*2,.39,.13,dark);
    panel('entry',bDoor,2.59,a-.07,1.87,.36);
    panel('exit',bDoor,2.59,a+.07,1.87,.36,Math.PI);
  }

  // Oak baffles and track lights over fresh fruit and the bakery.
  const fresh=fixtures.filter(f=>f.t==='produce');
  if(fresh.length) {
    const start=fresh[0].a-1.09,end=fresh.at(-1).a+1.12;
    const w=Math.min(2.88,c-.15,W-c-.15);
    const y=ceiling-.2;
    for(const d of [-1,1]) {
      box(c+d*w*.75,y+.14,(start+end)/2,.095,.105,end-start+.45,dark);
      for(const a of [start,end])box(c+d*w*.75,(H+y)/2,a,.024,H-y,.024,dark);
    }
    for(let i=0,n=Math.ceil((end-start)/.39);i<=n;i++) {
      const a=start+i*(end-start)/n;
      box(c,y,a,2*w,.215,.066,i%3?oakTint:0xc18a54,oak);
      if(i%3===0)for(const d of [-1,1]) {
        const x=c+d*w*.53;
        cyl(x,y-.185,a,.145,.186,dark);
        cyl(x,y-.285,a,.121,.023,0xffebcc,lamp);
      }
    }
    hang('trznice',c,start+.58,2.53,.91,2.98);
    if(end-start>6)hang('bio',c,end-.36,2.07,.72,2.97);
  }

  // Colour bands on the open ends rather than a solid wall of colour.
  for(const [i,row] of rows.entries()) {
    const f=fixtures.find(f=>f.b===row.b && f.cat===row.cat && f.along==='a');
    if(!f)continue;
    const a=f.a-f.len/2;
    if(f.t==='gondola') {
      box(row.b,1,a-.015,.907,1.76,.033,dark);
      box(row.b,.902,a-.041,.884,1.52,.025,i%4?oakTint:green,ribs);
      panel(i%4?'welcome':'bio',row.b,1.65,a-.06,.88,.42);
      for(const h of [.31,.76,1.21]) {
        box(row.b,h,a-.083,.87,.047,.097,dark);
        for(let j=0;j<5;j++)box(row.b+(j-2)*.154,h+.159,a-.088,.135,.258,.081,
          [0xf3db98,0xf5edce,0x829844,0xb9402a,0xe69d3e][(i+j)%5]);
      }
    }
    hang(row.cat,row.b,a+.34,2.04,.485,2.69);
  }

  for(const f of fixtures) {
    if(f.t==='bakery') {
      const d=f.b<W/2?1:-1, x=f.b+d*.192;
      box(x,2.82,f.a,.21,1.45,f.len,0x282420);
      box(x+d*.23,2.17,f.a,.62,.121,f.len,oakTint,oak);
      box(x+d*.514,2.101,f.a,.045,.02,f.len-.08,warm,lamp);
      const width=Math.min(f.len*.8,3.35);
      panel('bakery',x+d*.112,2.82,f.a,width,1.13,d*right);
      if(f.len>5)for(const dir of [-1,1])panel('bread',x+d*.118,2.83,f.a+dir*f.len*.365,f.len*.24,1.18,d*right);
      const pitch=f.len/Math.ceil(f.len/.46);
      for(let j=.5;j*pitch<f.len;j++)box(x+d*.58,3.55,f.a-f.len/2+j*pitch,1.54,.18,.082,oakTint,oak);
      for(const end of [-1,1])box(x,1.072,f.a+end*(f.len/2-.024),.535,2.14,.043,oakTint,oak);
    }
    if(f.t==='chiller') {
      box(f.b,2.83,f.a,f.len,1.5,.59,dark);
      box(f.b,2.165,f.a-.28,f.len,.12,.43,0xc0c6c8,steel);
      box(f.b,2.11,f.a-.5,f.len,.042,.032,0xf3ffff,lamp);
      const n=Math.max(1,Math.floor(f.len/4));
      for(let i=0;i<n;i++)panel(['fresh','orchard','deli','bread'][i%4],
        f.b-f.len/2+f.len*(i+.5)/n,2.87,f.a-.307,f.len/n-.21,1.16);
    }
    if(f.t==='self') {
      const d=f.face;
      box(f.b-d*.265,.525,f.a,.04,.981,.597,0x242628);
      panel('welcome',f.b-d*.292,.779,f.a,.53,.222,-d*right);
      box(f.b+.201*d,.948,f.a,.09,.081,.529,green);
      box(f.b,.739,f.a+.6*d,.44,.026,.55,0xd3dadb,steel);
      // Enclose the standard sloping display. The printed face sits 5 mm
      // off the case and stays inside the register's original footprint.
      box(f.b+.05*d,1.248,f.a,.324,.456,.56,dark);
      panel('scan',f.b+.217*d,1.263,f.a,.49,.311,d*right);
    }
    if(f.t==='till') {
      const a=f.a+1.53,x=f.b-.3;
      box(x,2.417,a,.484,.369,.251,dark);
      for(const d of [-1,1])panel('lane'+(f.i+1),x,2.44,a-d*.131,.431,.291,d===1?0:Math.PI);
      box(f.b,.47,f.a-1.62,.59,.56,.035,oakTint,ribs);
      panel('welcome',f.b,.481,f.a-1.645,.53,.246);
      box(f.b+.255,.789,f.a+.47,.026,.069,2.197,green);
      box(f.b+.123,1.07,f.a-.93,.112,.035,.149,0x76c4da,lamp);
    }
  }
  if(selfs.length) {
    const x=(selfs[0].b+selfs[1].b)/2;
    hang('express',x,layout.aTill1-.36,3.41,.577,2.79);
  }
  if(tills.length) {
    const x=tills.at(-1).b;
    hang('tills',x,layout.aTill1+.38,2.32,.56,2.86);
  }
  const fitted=kit.finish();
  return {dispose(){clearStock();fitted.dispose();}};
}
