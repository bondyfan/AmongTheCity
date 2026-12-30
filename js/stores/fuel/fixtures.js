import { kitchenKit } from '../mcdonalds/kit.js';
import { oak, steel, ribs, lamp, grout } from '../mcdonalds/materials.js';
import { fuelArt } from './labels.js';
import { ceilAt } from '../shellfx.js';

const dark=0x20262b, black=0x0d1113, chrome=0xb9c3c4, copper=0xbf7a3a;
const cream=0xf2e5cf, wood=0xc99057, white=0xfaf8f1, orange=0xff6909;

// x along a shelf, p out towards the aisle. Turn both geometry and print.
function side(k,f,dir=f.turn) {
  const yaw=dir*Math.PI/2;
  const at=(x,p)=>[f.b+dir*p,f.a+dir*x];
  return {
    box(x,y,p,w,h,d,c,m,angle=0) {
      const [b,a]=at(x,p); k.box(b,y,a,w,h,d,c,m,yaw+angle);
    },
    cyl(x,y,p,w,h,c,m) {
      const [b,a]=at(x,p); k.cyl(b,y,a,w,h,c,m);
    },
    sign(id,x,y,p,w,h) {
      const [b,a]=at(x,p); k.panel(id,b,y,a,w,h,yaw);
    },
  };
}

function automotive(k,f,H) {
  const {box,cyl,sign}=side(k,f);
  box(0,1.14,-.27,2.38,2.28,.064,dark);
  box(0,.08,0,2.39,.16,.59,black);
  for (const x of [-1.17,0,1.17]) box(x,1.18,-.21,.042,2.29,.096,chrome,steel);
  for (let i=0;i<30;i++) box(0,.26+i*.059,-.22,2.3,.011,.018,0x596062);
  box(0,2.18,.01,2.39,.35,.55,black);
  sign('auto',0,2.19,.293,2.33,.291);
  box(0,1.997,.15,2.25,.017,.19,cream,lamp);
  for (const y of [.23,.71,1.13,1.55]) {
    box(0,y,0,2.34,.039,.563,chrome,steel);
    box(0,y,.285,2.35,.061,.023,dark);
  }
  // 3D blister packs: folded webbing, steel cheeks, pin, orange handle.
  for (const y of [.75,1.17,1.59]) for(let i=0;i<6;i++) {
    const x=(i-2.5)*.381;
    box(x,y+.176,.014,.351,.348,.024,0x243741);
    box(x,y+.058,.104,.34,.102,.164,0xf26912);
    sign('pack',x,y+.061,.19,.336,.084);
    for(let j=0;j<7;j++) box(x-.053,y+.12+j*.026,.109,.204,.023,.121,j%2 ? 0xf75306 : orange);
    for (const u of [-.106,-.009]) box(x+u,y+.207,.17,.018,.193,.018,black);
    box(x+.107,y+.21,.097,.097,.195,.067,chrome,steel);
    for(const s of [-1,1]) {
      box(x+.107+s*.042,y+.225,.161,.014,.153,.045,0x818e95,steel);
      cyl(x+.107+s*.04,y+.17,.171,.025,.038,black);
    }
    box(x+.107,y+.204,.174,.09,.024,.035,copper,steel);
    box(x+.107,y+.289,.18,.12,.038,.051,orange);
    box(x+.108,y+.29,.209,.081,.017,.01,black);
  }
  // Lower shelf with washer fluid cans.
  for (let i=0;i<9;i++) {
    const x=(i-4)*.249;
    box(x,.42,.071,.207,.335,.245,i<5 ? 0x008cc4 : 0x285574,7);
    box(x,.42,.196,.165,.153,.009,cream);
    box(x,.39,.202,.167,.043,.005,0x1762a9);
    cyl(x-.061,.607,.07,.07,.045,0xff3821);
    box(x+.039,.616,.07,.094,.035,.038,0x348ab7);
  }
  sign('price',0,.721,.302,2.26,.205);
  const x=f.b+f.turn*.66, a=f.a-.93;
  const top=Math.min(H-.18,2.81);
  for(const s of [-1,1]) k.cyl(x+s*.49,(H+top)/2,a,.018,H-top,chrome,steel);
  k.box(x,top-.14,a,1.38,.316,.083,black);
  for(const dir of [-1,1]) k.panel('aisle',x,top-.14,a-dir*.045,1.34,.274,dir===1 ? 0 : Math.PI);
}

function cooler(k,f) {
  const {box,cyl,sign}=side(k,f);
  box(0,1.13,-.13,2.5,2.26,.514,dark);
  box(0,1.08,.148,2.38,1.87,.04,0x96aeb8);
  for(const s of [-1,1]) box(s*1.215,1.12,.245,.07,2.24,.311,dark);
  box(0,.097,.238,2.49,.194,.309,black);
  box(0,2.126,.31,2.51,.302,.183,black);
  sign('drinks',0,2.13,.407,2.36,.27);
  const labels=[0x2396c9,0xc62622,0x85bc49,0xf3a227,0x234473,0x962150];
  // The cut-away recess keeps bottles behind the rails, leaving handles
  // and strip lights forward of their labels.
  for (let row=0; row<5; row++) {
    const y=.224+row*.346;
    box(0,y,.27,2.4,.039,.224,0xd4e7ed,steel);
    box(0,y-.025,.387,2.34,.014,.022,0xd3f6ff,lamp);
    for (let j=0;j<18;j++) {
      const x=(Math.floor(j/6)-1)*.806+(j%6-2.5)*.118;
      const col=labels[(Math.floor(j/3)+row*2)%6];
      const drink=[0x418fa6,0x552919,0x44875a,0xf0af32,0x234777,0x813144][(Math.floor(j/3)+row*2)%6];
      cyl(x,y+.135,.301,.098,.218,drink,7);
      cyl(x,y+.145,.301,.1,.111,col);
      cyl(x,y+.125,.301,.102,.025,cream);
      cyl(x,y+.268,.301,.055,.055,drink,7);
      cyl(x,y+.3,.301,.055,.027,col);
    }
  }
  for(const x of [-1.21,-.403,.403,1.21]) {
    box(x,1.081,.392,.047,1.84,.077,black);
    box(x+.022,1.084,.43,.013,1.8,.01,0xd7faff,lamp);
    if (x<1) box(x+.084,1.03,.44,.031,.66,.058,chrome,steel);
  }
  for(let i=0;i<6;i++) box(0,.028+i*.023,.35,2.27,.011,.053,0x4e575e);
}

function sweets(k,f,i,dir) {
  const {box,sign}=side(k,f,dir);
  const island=f.kind==='island', n=island ? 3 : 4;
  const rear=island ? .016 : -.239;
  box(0,f.h/2,rear,1.81,f.h,.038,dark);
  box(0,.093,rear+.219,1.815,.186,.433,black);
  for(let j=0;j<n;j++) {
    const y=.19+.316*j;
    box(0,y,rear+.217,1.82,.031,.443,wood,oak);
    box(0,y,rear+.446,1.823,.048,.027,dark);
    for(let m=0;m<10;m++) {
      const x=(m-4.5)*.177;
      const id=(i+j*3+Math.floor(m/3))%8;
      const h=[.24,.206,.26,.18][id%4];
      box(x,y+.016+h/2,rear+.298,.16,h,.152,[0x992223,0xb87c23,0x835029][id%3]);
      sign('pack'+id,x,y+.016+h/2,rear+.376,.162,h);
      if (m%3===0) box(x,y,rear+.464,.096,.037,.006,0xffc442);
    }
  }
  box(0,f.h-.096,rear+.198,1.82,.19,.453,dark);
  sign('snacks',0,f.h-.097,rear+.431,.9,.172);
}

function service(k,L,chain,H) {
  const {box,cyl,panel,soft}=k, {W}=L.room;
  const {back,desk:a,coffee:c,register:b}=L;
  const face=back-.255;
  const band=chain.sign.bg;
  box(W/2,H/2,back-.11,W,H,.21,dark);
  box(W/2,1.36,face,W,2.72,.092,0x56493a,grout);
  for(let i=0;i<W;i+=.91) {
    const w=Math.min(W-i,.9), x=i+w/2;
    box(x,.522,a,w,.977,.83,wood,ribs);
    box(x,.125,a-.416,w,.172,.022,black);
    box(x,.916,a-.419,w,.072,.022,band);
    box(x,2.475,face-.066,w,.61,.112,wood,oak);
  }
  box(W/2,.996,a,W,.086,.92,dark);
  box(W/2,.958,a-.45,W,.017,.015,0xffdb9c,lamp);
  const strip=W/2-.76;
  for (const x of [strip/2,W-strip/2]) box(x,2.15,face-.154,strip,.024,.149,cream,lamp);
  box(W/2,2.764,a,W,.332,.44,dark);
  box(W/2,2.579,a,W,.024,.39,0xffdfae,lamp);
  panel('cash',b,2.76,a-.225,1.59,.292);
  panel('cafe',c,2.76,a-.225,1.59,.292);
  box(W/2,1.875,face-.147,1.49,.68,.059,black);
  panel('menu',W/2,1.875,face-.181,1.444,.645);
  // Warm pastry cases on the long counters and bagged coffee on the backbar.
  for (const dir of [-1,1]) {
    if (W<9.3) break;
    const x=W/2+dir*3.47;
    for (const s of [-1,1]) box(x+s*.785,1.342,a,.024,.604,.61,chrome,steel);
    box(x,1.67,a,1.61,.087,.646,dark);
    for (let row=0;row<2;row++) {
      const y=1.074+.277*row;
      box(x,y,a,1.56,.04,.624,wood,oak);
      box(x,y+.24,a-.21,1.5,.015,.075,0xffddb5,lamp);
      for (let i=-2;i<=2;i++) {
        const u=x+i*.294;
        soft(u,y+.053,a-.081,.255,.067,.37,.031,0xd89743);
        box(u,y+.105,a-.081,.25,.034,.38,row ? 0x7d9835 : 0xb66548);
        soft(u,y+.155,a-.081,.255,.074,.37,.034,0xe3aa64);
      }
    }
    for(let n=0;n<Math.min(3,Math.floor((W/2-2.5)/1.82));n++) {
      const mid=W/2+dir*(3.42+n*1.82);
      for (let row=0;row<3;row++) {
        const y=1.016+.346*row;
        box(mid,y,face-.17,1.8,.047,.265,wood,oak);
        for(let i=0;i<9;i++) {
          const u=mid+(i-4)*.19;
          box(u,y+.166,face-.182,.165,.28,.189,[0x855136,0x302724,0xbc8e52][(row+Math.floor(i/3))%3]);
          box(u,y+.16,face-.281,.097,.096,.014,cream);
        }
      }
    }
  }
  for(let i=0;i<Math.floor(W/1.76);i++){
    const x=1+i*1.76;
    cyl(x,(H+2.9)/2,a,.029,H-2.9,dark);
    cyl(x,H-.06,a,.112,.12,dark);
  }
  // Register, customer display, keypad and receipt printer.
  box(b,1.105,a,.56,.127,.455,0x343b40);
  box(b,1.27,a+.077,.068,.271,.086,chrome,steel);
  soft(b,1.44,a,.52,.33,.06,.025,black);
  panel('pin',b,1.44,a-.033,.472,.266);
  box(b+.401,1.13,a-.18,.182,.172,.222,black);
  box(b+.401,1.214,a-.21,.123,.049,.017,white);
  box(b-.39,1.138,a-.344,.15,.187,.134,dark);
  box(b-.39,1.181,a-.416,.122,.066,.016,0x7ad4d1,lamp);
  for(let j=0;j<3;j++)for(let i=-1;i<=1;i++)
    box(b-.39+i*.038,1.136-j*.026,a-.416,.03,.021,.015,j<2 ? chrome : i<0 ? 0xf0242a : 0x58ab65);
  // Bean-to-cup machine with two hoppers and nested takeaway cups.
  box(c,1.426,a,.68,.77,.542,black);
  box(c,1.085,a-.299,.693,.069,.214,chrome,steel);
  soft(c,1.681,a-.264,.678,.336,.112,.037,chrome,steel);
  panel('espresso',c,1.681,a-.325,.442,.25);
  for(const s of [-1,1]) {
    cyl(c+s*.164,1.933,a,.27,.25,0x513325,7);
    cyl(c+s*.164,2.066,a,.285,.027,black);
    box(c+s*.307,1.32,a-.28,.047,.455,.12,chrome,steel);
    cyl(c+s*.041,1.456,a-.336,.034,.127,chrome,steel);
    for(let j=0;j<9;j++) cyl(c+s*.508,1.13+j*.029,a-.17,.13,.025,cream);
    cyl(c+s*.508,1.117,a-.17,.115,.141,copper);
  }
  cyl(c,1.215,a-.327,.129,.19,cream);
  cyl(c,1.219,a-.327,.132,.093,band);
  cyl(c,1.308,a-.327,.105,.009,0x4c2b21);
  // Lit hot-dog roller between the register and the coffee station.
  const m=W/2;
  box(m,1.119,a,.846,.16,.509,chrome,steel);
  box(m,1.505,a,.868,.079,.546,band);
  box(m,1.457,a,.834,.018,.501,0xffd69a,lamp);
  for(const s of [-1,1])for(const q of [-1,1]) box(m+s*.401,1.31,a+q*.219,.029,.298,.029,dark);
  for(let j=0;j<6;j++) {
    box(m,1.22,a+.192-j*.076,.789,.051,.056,chrome,steel);
    for(const s of [-1,1]) soft(m+s*.184,1.269,a+.192-j*.076,.314,.048,.055,.022,0xb45327);
  }
}

export function fuelFixtures(site,L,group,lighting) {
  const art=fuelArt(site.chain);
  const k=kitchenKit(site,L,group,lighting,art);
  const H=ceilAt(site,0)-site.floor-.04;
  const shotBoxes=[];
  for(const [i,f] of L.fixtures.entries()) {
    if (f.kind==='straps') automotive(k,f,H);
    if (f.kind==='cooler') cooler(k,f);
    if (f.kind==='snacks') sweets(k,f,i,f.turn);
    if (f.kind==='island') for (const s of [-1,1]) sweets(k,f,i,s);
    const [x,z]=L.room.at(f.a,f.b);
    shotBoxes.push({kind:'prop',x,z,y:group.matrix.elements[13]+site.floor+.03+f.h/2,
      hx:f.w/2,hy:f.h/2,hz:f.d/2,yaw:Math.atan2(site.nx,site.nz)});
  }
  service(k,L,site.chain,H);
  const [u,v]=site.local(site.door.x,site.door.z);
  k.panel('open',u-L.room.r.u0,2.88,L.room.r.v1-v-.061,1.22,.354);
  const fit=k.finish();
  return {colliders:L.colliders,shotBoxes,dispose(){fit.dispose(); art.texture.dispose();}};
}
