import { oak,steel,tiles,lamp,ribs,grout } from './materials.js';

const dark=0x20201f,ink=0x121414,chrome=0xabb1b3,white=0xf5f2e7,timber=0xcc9761;

function register({box,panel},x,a) {
  box(x,1.04,a,.3,.04,.22,ink);
  box(x,1.16,a,.064,.21,.08,chrome,steel);
  box(x,1.305,a,.39,.255,.084,dark);
  panel('till',x,1.305,a-.044,.342,.218);
  box(x+.32,1.1,a-.18,.106,.157,.15,dark);
  box(x+.32,1.12,a-.26,.084,.085,.014,0x679a96);
  box(x+.32,1.056,a-.26,.074,.009,.015,0x71dd60,lamp);
}

function coffee({box,cyl},x,a) {
  box(x,1.22,a,.93,.43,.48,ink);
  box(x,1.47,a,.97,.18,.52,chrome,steel);
  box(x,1.055,a-.24,.98,.054,.28,chrome,steel);
  for(const s of [-1,1]){
    cyl(x+s*.23,1.67,a,.21,.22,0x413125);
    cyl(x+s*.23,1.79,a,.22,.038,ink);
    box(x+s*.23,1.37,a-.29,.17,.1,.152,dark);
    box(x+s*.23,1.48,a-.267,.133,.066,.02,0x85e3cf,lamp);
    cyl(x+s*.23,1.143,a-.3,.108,.12,white);
    for(let i=0;i<5;i++)cyl(x+s*.61,1.103+.042*i,a,.095,.123,white);
  }
}

function line({box,cyl,panel},b,a,len,D,H) {
  const cabinet=Math.min(1.97,H-.234);
  const count=Math.max(2,Math.floor(len/1.26)),step=len/count;
  box(b,H/2,D-.065,len,H,.105,0xc0c7c0,grout);
  box(b,.44,D-.46,len,.88,.71,0x808689,steel);
  box(b,.918,D-.47,len,.076,.75,chrome,steel);
  for(let i=0;i<count;i++){
    const x=b-len/2+step*(i+.5);
    box(x,cabinet,D-.37,step-.03,.45,.58,chrome,steel);
    box(x,cabinet-.241,D-.37,step-.07,.023,.55,white,lamp);
    box(x,.49,D-.829,step-.045,.72,.022,0x818b8b,steel);
    box(x,.82,D-.863,.36,.028,.052,dark);
    if(i%3===0) {
      box(x,1.25,D-.407,step*.83,.59,.63,dark);
      for(let j=0;j<3;j++){
        box(x,1.09+j*.17,D-.73,step*.78,.128,.045,0x68351a);
        box(x,1.139+j*.17,D-.756,step*.76,.015,.022,0xff9632,lamp);
      }
    } else {
      box(x,1.064,D-.38,step*.8,.25,.58,chrome,steel);
      for(const s of [-1,1])box(x+s*.22,1.17,D-.62,.052,.082,.39,ink);
    }
    if(i%2===1){
      box(x,cabinet-.004,D-.69,.56,.303,.063,ink);
      panel('menu'+i%6,x,cabinet-.005,D-.724,.508,.272);
    }
  }
  if(D-a>3.18) {
    box(b,.84,a+2.03,len*.87,.24,.64,chrome,steel);
    for(const s of [-1,1])box(b+s*len*.413,.38,a+2.03,.1,.75,.53,chrome,steel);
    for(let j=-2;j<=2;j++)box(b+j*len*.15,1.03,a+2.03,.34,.15,.25,j%2?0xa73d19:timber);
  }
}

function pack({box,cyl,panel},x,a) {
  box(x,1.046,a,.6,.03,.35,0x392c22);
  box(x-.104,1.218,a,.214,.314,.144,0xcc9c64,oak);
  box(x-.104,1.368,a,.228,.039,.159,0x996c42);
  panel('arches',x-.104,1.22,a-.074,.132,.122);
  cyl(x+.14,1.169,a,.131,.206,white);
  cyl(x+.14,1.255,a,.146,.03,0xa12214);
  cyl(x+.14,1.29,a,.15,.022,white);
  cyl(x+.14,1.354,a,.011,.13,white);
}

export function service(kit,layout,H) {
  const {box,cyl,panel}=kit;
  const {a,b,len}=layout.fixtures.find(f=>f.t==='counter');
  const {D,W}=layout.room;
  const left=b-len/2,right=b+len/2;
  const compact=len<5.15,coffeeBar=len>=7.7;
  const low=H<2.87;
  const base=low?H-.07:Math.min(H-.52,2.795);
  const h=Math.min(.70,Math.max(.315,base-1.954)),lip=base-h;
  // Continuous quartz pass with kick lighting, a fluted oak till bay and
  // a tiled collection bay. Staff and the customer's reach stay on plan.
  box(b,.502,a,len-.062,.976,.717,dark);
  box(b,.536,a-.36,len,.868,.052,0xb38a5f,ribs);
  box(b,.11,a-.395,len,.036,.03,0xffb84f,lamp);
  box(b,.943,a-.398,len,.029,.03,0xffd489,lamp);
  box(b,.988,a,len+.028,.075,.864,white);
  const mid=layout.counter[Math.floor(layout.counter.length/2)].b;
  if(!compact){
    const w=len*.29;
    box(mid,.55,a-.394,w,.843,.043,0x3f4544,tiles);
    box(mid,.55,a-.422,.803,.697,.044,dark);
    panel('arches',mid,.55,a-.447,.697,.656);
  }
  register(kit,layout.counter[0].b-.08,a);
  if(!compact)pack(kit,mid+.32,a-.06);
  if(coffeeBar)coffee(kit,right-.93,a+.111);
  line(kit,b,a,len,D,H);
  // A dropped dark bulkhead and timber ceiling frame the lightboxes.
  const fascia=H-base;
  if(!low) {
    box(b,base+fascia/2,a+.28,len+.17,fascia,.99,0x292a28,tiles);
    box(b,base+.029,a-.223,len+.14,.033,.021,0xffdb9c,lamp);
    box(b,H-.089,a+.577,len+.26,.121,2.43,timber,ribs);
    const logoW=Math.min(3.21,len*.55,(fascia-.248)*4.22);
    const logoH=logoW/4.24;
    const logoY=base+Math.min((fascia-.12)/2,.502);
    box(b,logoY,a-.242,logoW+.073,logoH+.052,.055,ink);
    panel('sign',b,logoY,a-.273,logoW,logoH);
  }
  const count=Math.min(7,Math.max(3,Math.round(len/1.31)));
  const w=(len-.1)/count;
  for(let i=0;i<count;i++){
    const x=left+.05+(i+.5)*w;
    box(x,base-h/2,a+.135,w-.008,h,.094,ink);
    panel(i===Math.floor(count/2)?'ticket':'menu'+(i>count/2?i-1:i)%6,x,base-h/2,a+.085,w-.055,h-.055);
    box(x,lip-.026,a+.121,w,.047,.18,dark);
  }
  if(!compact && lip>1.91) {
    for(const [x,id] of [[left+len*.158,'pay'],[mid,'collect'],[right-len*.158,coffeeBar?'cafe':'collect']]){
      if(!coffeeBar && x>mid)continue;
      box(x,lip-.13,a-.065,1.27,.214,.116,ink);
      panel(id,x,lip-.13,a-.126,1.231,.194);
    }
  }
  for(const s of [-1,1]) {
    const x=b+s*len/2;
    box(x,lip/2,a,.099,lip,.593,0x312e29,tiles);
    box(x,H/2,(D+a)/2,.092,H,D-a,0x4b4c49,tiles);
    box(x-s*.052,Math.min(1.86,H-.15),(D+a)/2,.03,.046,D-a,0xffddb5,lamp);
    const gap=s>0?W-right:left;
    if(gap<.15)continue;
    const m=x+s*gap/2;
    box(m,H/2,a,gap,H,.171,0x41413e,tiles);
    box(m,.112,a-.096,gap,.221,.044,ink);
    box(m,H-.15,a-.128,gap,.088,.083,0xffda92,lamp);
    box(x+s*.12,H/2,a-.11,.231,H,.12,timber,ribs);
    const n=Math.min(5,Math.floor((gap-.34)/1.64));
    for(let i=0;i<n;i++){
      const u=x+s*(.34+(i+.5)*1.64);
      const cy=Math.min(H-.88,1.618);
      box(u,cy,a-.133,1.349,1.365,.08,0x191918);
      panel('print'+((i+(s>0?1:0))%2),u,cy,a-.177,1.30,1.31);
    }
  }
}
