import { kitchenKit } from './kit.js';
import { service } from './counter.js';
import { oak,steel,lamp,ribs } from './materials.js';

const dark=0x20201f,ink=0x141619,chrome=0xc0c1bf,white=0xf5f2e7,timber=0xcf9d64,gold=0xf8b919;

function kiosk({box,cyl,soft,panel},{a,b},H,i) {
  box(b,.025,a,.645,.05,.403,chrome,steel);
  for(const s of [-1,1]){
    cyl(b+s*.123,.373,a,.063,.713,chrome,steel);
    cyl(b+s*.123,(1.98+H)/2,a,.029,H-1.98,dark);
    cyl(b+s*.123,H-.04,a,.065,.076,chrome,steel);
  }
  soft(b,1.317,a,.646,1.426,.152,.086,0x535650,steel);
  soft(b,1.317,a,.649,1.428,.015,.086,0x242526);
  for(const s of [1,-1]) {
    const yaw=s<0?Math.PI:0;
    soft(b,1.317,a-s*.084,.628,1.416,.027,.081,white,7);
    soft(b,1.454,a-s*.099,.546,1.028,.012,.042,chrome,steel);
    soft(b,1.454,a-s*.113,.533,1.016,.018,.034,ink,7);
    panel('kiosk'+(i%2),b,1.454,a-s*.123,.497,.96,yaw);
    // Optical sensor and a recessed grille above the touchscreen.
    soft(b+.184*s,1.982,a-s*.1,.024,.024,.009,.012,ink);
    for(let j=-4;j<=4;j++)box(b+j*.014,1.982,a-s*.1,.007,.006,.008,0x686967);
    box(b-.157*s,.855,a-s*.107,.088,.087,.022,dark);
    box(b-.157*s,.848,a-s*.122,.048,.036,.014,0xd53519,lamp);
    soft(b,.795,a-s*.155,.132,.229,.115,.013,ink);
    box(b,.837,a-s*.217,.101,.082,.01,0x174340,7);
    for(let j=0;j<3;j++)
      box(b-.011*s,.85-j*.012,a-s*.223,.05-j*.009,.003,.003,0xb0debe,lamp);
    box(b,.803,a-s*.223,.072,.004,.003,0x78b696);
    for(let k=0;k<4;k++)for(let j=-1;j<2;j++)
      box(b+j*.033,.785-.023*k,a-s*.218,.022,.013,.012,k===3?[0xbf2626,gold,0x54a148][j+1]:0x999995);
    box(b+s*.171,.857,a-s*.113,.129,.026,.037,dark);
    box(b+s*.171,.819,a-s*.138,.093,.069,.011,white);
    for(let j=0;j<4;j++)box(b+s*.17,.833-j*.01,a-s*.145,.072,.003,.002,0x81827e);
    box(b,.975,a-s*.124,.069,.008,.01,0x99db70,lamp);
  }
}

function pendant({box,cyl},b,a,H,shade) {
  const y=Math.min(2.27,H-.34);
  cyl(b,(y+H)/2,a,.017,H-y,ink);
  cyl(b,H-.089,a,.107,.158,ink);
  cyl(b,y+.18,a,.126,.159,ink);
  cyl(b,y+.081,a,.312,.107,shade);
  cyl(b,y+.048,a,.445,.07,shade);
  cyl(b,y,a,.54,.064,shade);
  cyl(b,y-.037,a,.493,.019,0xffe6bc,lamp);
}

function seating(kit,layout,H) {
  const {box,cyl,soft}=kit;
  let index=0;
  for(const f of layout.fixtures) {
    const {t,b,a}=f;
    if(t!=='table4')continue;
    const bench=index%3===0;
    cyl(b,.019,a,.471,.038,dark);
    cyl(b,.36,a,.094,.72,ink);
    box(b,.705,a,1.165,.052,.756,timber,oak);
    box(b,.742,a,1.2,.027,.798,white);
    if(bench) {
      box(b,.219,a+.718,1.31,.434,.486,0x553727,oak);
      box(b,.439,a+.718,1.31,.078,.515,0x9b694c);
      soft(b,.714,a+.955,1.31,.632,.11,.056,0xad7550);
    }
    for(const s of [-1,1])for(const side of [-1,1]) {
      if(bench&&side===1)continue;
      const x=b+s*.3,z=a+side*.72;
      const color=(index+s)%4===0?timber:gold;
      box(x,.429,z,.421,.047,.411,color);
      soft(x,.709,z+side*.195,.427,.383,.035,.092,color);
      for(const q of [-1,1]){
        for(const v of [-1,1])box(x+q*.16,.205,z+v*.154,.023,.41,.023,ink);
        box(x+q*.153,.539,z+side*.19,.021,.224,.022,ink);
      }
    }
    if(index%2===0)pendant(kit,b,a,H,index%4===0?dark:gold);
    if(index%3===1){
      box(b+.424,.837,a,.14,.164,.1,chrome,steel);
      box(b+.424,.926,a,.111,.038,.019,white);
    }
    index++;
  }
}

// All fittings use the same local metres and floor as the store's actual
// interaction points. Keep the counter accessible from end to end.
export function restaurant(site,layout,group,lighting,H) {
  const kit=kitchenKit(site,layout,group,lighting);
  const {box,panel}=kit;
  const {r,W,D,bd}=layout.room;
  const colliders=[],shotBoxes=[];
  const base=site.floor+.03;
  function obstacle(b,a,w,d,h,walk=true,bottom=0){
    const u=r.u0+b,v=r.v1-a;
    if(walk)colliders.push([u-w/2,u+w/2,v-d/2,v+d/2]);
    const [x,z]=site.world(u,v);
    shotBoxes.push({kind:'prop',x,z,y:group.matrix.elements[13]+base+bottom+h/2,
      hx:w/2,hy:h/2,hz:d/2,yaw:Math.atan2(site.nx,site.nz)});
  }
  service(kit,layout,H);
  seating(kit,layout,H);
  let i=0;
  for(const f of layout.fixtures) {
    const {a,b,t,len}=f;
    if(t==='kiosk'){
      kiosk(kit,f,H,i++);
      obstacle(b,a,.664,.402,2.025);
    }
    if(t==='counter') {
      obstacle(b,a,len,.859,1.025);
      obstacle(b,a,len,.4,H-1.95,false,1.95);
      const left=b-len/2,right=b+len/2;
      if(left>.15)obstacle(left/2,a,left,.19,H);
      if(W-right>.15)obstacle((right+W)/2,a,W-right,.19,H);
      if(D-a>3.18)obstacle(b,a+2.03,len*.87,.64,.96);
    }
    if(t==='steel')obstacle(b,D-.46,len,.763,.955);
    if(t==='table4')obstacle(b,a,1.2,.8,.76);
    if(t==='chair')obstacle(b,a,.42,.42,.86,false);
    if(t==='bin'){
      box(b,.542,a,.737,1.084,.618,timber,ribs);
      box(b,1.108,a,.76,.063,.644,dark);
      for(const s of [-1,1]){
        box(b,.881,a+s*.318,.527,.21,.03,ink);
        panel('bin',b,.658,a+s*.317,.568,.096,s>0?Math.PI:0);
      }
      obstacle(b,a,.76,.66,1.14);
    }
  }
  // Oak rafts over the seating and a dark recessed runway from the door.
  for(const [lo,hi] of [[0,bd-4.1],[bd+4.1,W]]) {
    if(hi-lo<.64)continue;
    const d=layout.aC-.655;
    box((lo+hi)/2,H-.061,d/2,hi-lo,.102,d,timber,ribs);
    box((lo+hi)/2,H-.119,d-.08,hi-lo,.012,.066,0xffd385,lamp);
  }
  return {...kit.finish(),colliders,shotBoxes};
}
