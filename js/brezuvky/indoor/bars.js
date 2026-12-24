import { alongX,entry,counter,poolTable } from './layout.js';
import { BRASS,WOOD,LAMP,RED,RUG,TILE,oak,walnut,ivory,gold,black,half } from './studio.js';
import { ivy,plant,sofa,table } from './fittings.js';

function bar(k,x,z,width,club) {
  const {box,ball,cyl,rod,block,light,random}=k;
  const face=club?0x332333:0xb05634,top=club?0x252436:0xb9542a;
  box(x,.52,z,width,1.04,.67,face,WOOD);
  block(x,z,width,.78,1.14);
  for(const h of [.11,.24,.91,1.024])
    box(x,h,z,width+.03,.043,.697,h>.24?gold:walnut,BRASS);
  for(let i=0;i<8;i++)box(x+(i/7-.5)*width,.577,z+.341,.041,.65,.025,walnut,WOOD);
  box(x,1.085,z,width+.17,.103,.849,top,WOOD);
  box(x,.95,z+.358,width,.017,.024,club?0xff2e2f:0xffbd63,LAMP);
  rod(x-width*.5,.204,z+.491,x+width*.5,.204,z+.491,.048,gold);
  box(x,1.368,z-1.566,width,2.74,.284,walnut,WOOD);
  box(x,1.786,z-1.394,width-.27,1.593,.102,0x263344,BRASS);
  block(x,z-1.56,width,.38,2.74);
  const bottles=[0x287649,0xb55a1c,0x325779,0x659071,0x732127];
  for(let n=0;n<3;n++) {
    const y=1.054+n*.487;
    box(x,y,z-1.264,width,.065,.336,oak,WOOD);
    box(x,y+.045,z-1.159,width-.14,.027,.039,n===2?0x8ec9ff:0xffb255,LAMP);
    for(let i=0;i<21;i++) {
      if(random()<.18)continue;
      const u=x+(i-10)*width/22,v=z-1.26,h=.151+.093*random(),c=bottles[i%5];
      cyl(u,y+h/2+.033,v,.092,h,.09,c,BRASS);
      cyl(u,y+h+.073,v,.047,.107,.045,c,BRASS);
      cyl(u,y+.136,v,.094,.084,.093,i%2?0xf9d99b:0xcad3c6);
    }
  }
  for(const s of [-1,1]) {
    const u=x+s*(width/2-.117);
    for(const v of [z-.216,z-1.241]) {
      cyl(u,1.887,v,.126,1.614,.126,gold,BRASS);
      for(const h of [1.175,2.571])cyl(u,h,v,.213,.082,.213,gold,BRASS);
    }
    block(u,z-.216,.142,.144,2.7);
  }
  box(x,2.692,z-.569,width+.19,.232,1.901,walnut,WOOD);
  ivy(k,x,2.746,z+.411,width);
  light(x,z,.99,width*.53,.58);
  for(const s of [-1,0,1]) {
    cyl(x+s*1.65,2.565,z,.218,.048,.218,0xffcb7a,LAMP);
    cyl(x+s*.205,1.221,z+.15,.082,.16,.082,0xc3ebee,BRASS);
    cyl(x+s*.205,1.306,z+.15,.084,.01,.084,0xffdeb0);
  }
  for(const i of [-2,-1,0,1,2]) {
    if(i===0)continue;
    const u=x+i*(club?.829:.698),v=z+.812;
    cyl(u,.765,v,.433,.11,.433,club?0xccc19c:0x9d542d,WOOD);
    block(u,v,.42,.42,.811);
    if(club) {
      cyl(u,.407,v,.079,.689,.079,black,BRASS);
      cyl(u,.061,v,.431,.11,.431,black,BRASS);
      cyl(u,.321,v,.348,.024,.348,gold,BRASS);
    } else {
      for(const a of [-1,1])for(const b of [-1,1])
        rod(u+a*.183,.013,v+b*.183,u+a*.128,.73,v+b*.128,.043,oak,WOOD);
      cyl(u,.298,v,.426,.04,.426,oak,WOOD);
      for(const a of [-1,1])rod(u+.157*a,.71,v+.131,u+.173*a,1.128,v+.191,.044,oak,WOOD);
      box(u,1.124,v+.191,.39,.066,.048,oak,WOOD);
    }
  }
  if(club) {
    for(const y of [.15,.947])box(x,y,z+.37,width,.042,.032,0xff201c,RED);
    box(x,.091,z+.48,width+.16,.14,.088,0x732127);
    box(x,.111,z+.538,width+.13,.023,.013,0xff4229,LAMP);
  }
  // Twin taps and drip tray.
  box(x-1.19,1.146,z,.543,.022,.28,black,BRASS);
  cyl(x-1.19,1.37,z-.103,.075,.458,.075,gold,BRASS);
  for(const s of [-1,1]) {
    rod(x-1.19,1.451,z-.103,x-1.19+s*.173,1.451,z+.04,.054,gold);
    ball(x-1.19+s*.173,1.51,z+.04,.052,.149,.052,black);
  }
}

function billiards(studio) {
  const k=alongX(studio,poolTable.x,entry,poolTable.z);
  const {cyl,box,ball,rod,block,cone,flush}=k;
  const x=0,z=0;
  box(x,.591,z,1.56,.36,2.86,walnut,WOOD);
  box(x,.776,z,1.45,.039,2.77,0x147058,RUG);
  block(x,z,1.66,2.98,.86);
  for(const s of [-1,1]) {
    box(x+s*.775,.794,z,.112,.102,2.944,oak,WOOD);
    box(x,.794,z+s*1.432,1.658,.102,.107,oak,WOOD);
    for(const t of [-1,1])box(x+s*.61,.25,z+t*1.219,.198,.5,.198,walnut,WOOD);
    for(const t of [-1,0,1])cyl(x+s*.725,.844,z+t*1.373,.143,.017,.143,black);
    for(let i=-3;i<=3;i++)ball(x+s*.768,.846,z+i*.345,.024,.005,.024,ivory);
  }
  for(const i of [-1,1]) {
    rod(x,2.374,z+.75*i,x,2.837,z+.75*i,.036,gold);
    cone(x,2.287,z+.75*i,.56,.279,.56,0x137752,BRASS);
    cyl(x,2.144,z+.75*i,.561,.039,.561,gold,BRASS);
    cyl(x,2.119,z+.75*i,.51,.025,.51,0xffe6ac,LAMP);
  }
  flush('Restaurace s kulečníkem');
  const balls=[];
  for(let i=0;i<7;i++) {
    studio.ball(0,0,0,.074,.074,.074,[ivory,0xcc241c,0xe4b11d,black,0x48914a,0x2441b3,0xbb5935][i],BRASS);
    const mesh=flush('Kulečníková koule');
    const start=i===0?[0,.874]:[(i%3-1)*.09,-.54-Math.floor(i/3)*.094];
    const end=[.51*Math.sin(2.59*i+.33),1.04*Math.cos(i*1.73+.8)];
    balls.push({mesh,start,end});
  }
  let elapsed=0,playing=false;
  function step(dt) {
    if(!playing && dt>0)return;
    elapsed=Math.min(3,elapsed+dt);
    for(const [i,{mesh,start,end}] of balls.entries()) {
      const t=Math.max(0,elapsed-.37)/2.63;
      const a=i===0?[0,start[1]-1.32*Math.min(1,elapsed/.37)]:start;
      const u=1-(1-t)**3;
      mesh.position.set(poolTable.x-a[1]-(end[1]-a[1])*u,entry+.834,poolTable.z+a[0]+(end[0]-a[0])*u);
    }
    if(elapsed>=3)playing=false;
  }
  step(0);
  return {step,play(){elapsed=0;playing=true;}};
}

export function bars(k) {
  const {box,solid,label}=k;
  for(const x of [6.15,16.18]) {
    const left=x<10,a=left?-5.81:-5.5,b=left?-2.28:-2.74;
    solid(x,1.54,(-10.9+a)/2,.166,3.08,10.9+a,0x38222a);
    solid(x,1.54,(b-.18)/2,.166,3.08,-.18-b,0x38222a);
    box(x,2.806,(a+b)/2,.199,.548,b-a,walnut,WOOD);
    for(const z of [a,b])box(x,1.28,z,.226,2.56,.099,gold,BRASS);
    label(left?'WELLNESS':'MOULIN ROUGE',x-.115,2.79,(a+b)/2,2.33,.327,-half);
  }
  box(11.17,-.021,-5.54,10.04,.042,10.72,0x503b36,TILE);
  box(11.17,1.54,-10.835,10.03,3.08,.099,black);
  for(const [x,w] of [[7.09,1.88],[15.832,.704]])box(x,1.54,-.227,w,3.08,.09,black);
  k.flush('Chodba wellness');
  bar(alongX(k,counter.x,entry,counter.z),0,0,3.94,false);
  return billiards(k);
}

// The two recessed arches and the boarded service door are on the
// same side as the pool rock, above the backs of the upholstered booths.
function alcoves({T,add,box,rod,block,label}) {
  const wall=0x47404a,back=0x121018;
  const lintel=new T.Shape();
  lintel.moveTo(-.97,1.43);
  lintel.absellipse(0,1.43,.97,.952,Math.PI,0,true);
  lintel.lineTo(.97,3.08);
  lintel.lineTo(-.97,3.08);
  lintel.closePath();
  const curve=new T.ExtrudeGeometry(lintel,{depth:.28,bevelEnabled:false,curveSegments:12});
  box(28.742,1.54,-5.54,.088,3.08,10.72,back);
  let start=-10.79;
  for(const z of [-8.32,-5.52]) {
    box(28.54,1.54,(start+z-.97)/2,.28,3.08,z-.97-start,wall);
    box(28.54,.42,z,.28,.84,1.94,wall);
    box(28.531,.853,z,.33,.041,1.971,black,BRASS);
    add(curve,28.68,0,z,1,1,1,wall,0,0,-half);
    start=z+.97;
  }
  curve.dispose();
  box(28.54,1.54,(start-.18)/2,.28,3.08,-.18-start,wall);
  block(28.56,-5.54,.41,10.72,3.08);
  const z=-2.38;
  box(28.374,1.176,z,.067,2.352,1.802,black);
  for(let i=0;i<16;i++)
    box(28.333,1.125,z-.789+.105*i,.046,2.25,.102,i%3?0xb7794b:0xc78151,WOOD);
  label('VSTUP ZAKÁZÁN',28.303,1.728,z,.502,.123,-half);
  rod(28.243,1.042,z-.552,28.243,1.042,z-.704,.041,gold);
}

// One continuous room from the far edge of the pool to the long bar.
export function poolClub(k) {
  const {box,solid,light}=k;
  const x=22.45,z=-8.948;
  k.nightCounter={x,z,yaw:0};
  box(22.49,-.021,-5.54,12.62,.042,10.72,0x2a2330,RUG);
  box(22.495,1.54,-10.828,12.61,3.08,.121,0x281f2a);
  alcoves(k);
  bar(k,x,z,5.74,true);
  box(x,3.026,-8.14,6.12,.06,1.47,0xe83220,RED);
  light(x,-4.43,.57,1,1);
  // Booths behind and beside the low podium.
  for(const u of [18.09,26.67]) {
    const w=u>22?2.36:1.93;
    sofa(k,u,-8.715,w,1);
    sofa(k,u,-6.173,w,-1);
    table(k,u,-7.415,w*.71);
    plant(k,u,-10.032,0,1.63);
    k.lamp(u,-7.393,2.964,.212);
  }
  sofa(k,26.44,-2.954,1.955,-1);
  table(k,26.44,-4.217,1.43);
  solid(19.713,1.541,-6.61,.274,3.08,.257,0x302831);
  ivy(k,19.718,3.023,-6.533,.41);
  ivy(k,25.26,3.015,-5.29,.43);
  for(const u of [19.74,25.26]) {
    box(u,2.71,-3.194,.384,.511,.346,black);
    k.cyl(u,2.664,-3.374,.217,.022,.217,0x342c36,0,half);
    k.cyl(u,2.828,-3.374,.071,.02,.071,0x777367,0,half);
  }
  return k.flush('Noční bar a boxy u bazénu');
}
