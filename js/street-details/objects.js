import { at } from '../propkit.js';
import { frame, TAG, tag } from './kit.js';
import { cup } from './litter.js';

// A folded broadsheet with a dog-eared corner, a masthead and columns.
function news({block,tile,face},ink,folded=false) {
  if (folded) {
    block(0,0,0,.123,.016,.281,0xdedbc8);
    tile(0,.018,-.095,.105,.034,ink);
    tile(0,.018,-.03,.099,.063,0x71807f);
    for (let i=0;i<5;i++) tile(0,.018,.02+i*.022,.095,.008,0x656361);
    return;
  }
  block(0,0,0,.297,.008,.341,0x948b76,.04);
  block(0,.007,0,.291,.007,.33,0xe6e1d3);
  tile(0,.015,-.118,.256,.039,ink);
  tile(-.078,.015,-.036,.095,.075,0x65777b);
  for (let i=0;i<8;i++) {
    const z=-.076+i*.028;
    tile(.053,.015,z,i%3 ? .137 : .118,.009,0x666560);
    if(i>2) tile(-.078,.015,z,.092,.008,0x73706a);
  }
  face([.087,.016,.165],[.145,.037,.165],[.145,.016,.099],[.112,.016,.127],0xc1bba8);
}

// The player bicycle is always at +1.23. The lock loops over an empty
// rail on the other side, leaving its centre hollow.
function lock({line,block},colour) {
  const rim=[[-.067,.54,0],[-.067,.809,0],[-.039,.841,0],[.039,.841,0],[.067,.809,0],[.067,.54,0]];
  for(let i=1;i<rim.length;i++) line(rim[i-1],rim[i],.023,0x292f33);
  block(0,.512,0,.198,.053,.044,colour);
  block(-.044,.523,.024,.044,.032,.012,0x222729);
}

function lost({block,line},colour,umbrella) {
  if(umbrella) {
    block(.003,0,0,.209,.061,.059,colour);
    for(const z of [-.023,0,.023]) line([-.104,.058,z],[.107,.046,z],.014,colour);
    block(.024,-.001,0,.027,.072,.064,0x282630);
    block(-.121,.018,0,.041,.023,.024,0x91857c);
    block(.137,.012,0,.063,.041,.042,0x342b28);
    return 'umbrella';
  }
  block(0,0,0,.106,.023,.085,colour);
  block(-.064,0,0,.035,.03,.095,colour);
  block(-.061,.03,0,.012,.003,.095,0xf2dfa8);
  block(.012,0,.051,.067,.022,.028,colour,-.47);
  for(let i=0;i<4;i++) block(.065,0,.03-i*.02,.047+(i%3)*.008,.02,.018,colour);
  return 'glove';
}

// Stay on the ledge between stone shaft and plinth edge.
function votive({ring},colour) {
  ring(0,0,0,.017,.056,.055,8,0x46413d);
  ring(0,.017,0,.113,.051,.047,8,colour);
  ring(0,.13,0,.024,.057,.032,8,0x9d8353,1);
  ring(0,.154,0,.009,.023,.023,7,0x423e36,1);
}

// Tessellated paper silhouette and cat pictogram, without contact details.
// Offset the side-facing planes enough to survive distant Float32 grids.
function flyer({face},colour,bias) {
  const panel=(l,r,b,t,d,c)=>face([l,b,d],[r,b,d],[r,t,d],[l,t,d],c);
  face([-.114,-.106,0],[.091,-.147,0],[.116,.103,0],[-.086,.126,0],colour);
  for(let i=0;i<6;i++) {
    const x=-.09+i*.031;
    panel(x,x+.025,-.143+(i%3)*.018,-.088,bias,0xdedbc8);
  }
  panel(-.092,.092,-.088,.151,bias,0xf6edd7);
  const dark=0x343338, d=bias*2;
  panel(-.074,.074,.105,.132,d,colour);
  panel(-.045,.045,-.012,.045,d,dark);
  for(const s of [-1,1]) {
    const l=s<0 ? -.045 : .006;
    face([l,.045,d],[l+.039,.045,d],[l+(s<0 ? .009 : .038),.079,d],[l+(s<0 ? 0 : .027),.079,d],dark);
    panel(.023*s-.009,.023*s+.009,.016,.029,d+bias,0xe3c25e);
  }
  panel(-.065,.065,-.047,-.034,d,dark);
  panel(-.049,.049,-.069,-.06,d,dark);
}

export function attached(site,{sink,col}) {
  const {f,x,y,z,h,rnd,cabinet}=site;
  const local=(u,a,v,angle=0)=>{
    const [px,pz]=at(x,z,h,u,v);
    return frame(sink,col,px,y+a,pz,h+angle);
  };
  const side=rnd(56)<.5 ? -1 : 1;
  const colour=[0x903d35,0x225f6e,0xd79930,0x454576][Math.floor(rnd(57)*4)];
  switch (f.k) {
    case 'bench':
      // The outer strip stays clear of hips and arm caps. The builder
      // excludes divided seats and short sections of continuous rows.
      if (rnd(59)<.38) {
        news(local(side*.718,site.seat,.025),colour,true);
        return 'news';
      }
      cup(local(side*.728,site.seat,f._bench==='village' ? .126 :
        f._bench==='estate' || f._bench==='iron' ? .015 : rnd(58)<.5 ? -.042 : .072),colour);
      return 'coffee';
    case 'picnic':
      news(local(side*.53,.745,.04,(rnd(59)-.5)*.51),colour);
      return 'news';
    case 'bikerack':
      lock(local(rnd(60)<.55 ? -.93 : -.31,0,(rnd(61)-.5)*.37),colour);
      return 'lock';
    case 'shelter': {
      const mark=sink.mark();
      const type=lost(local(side*(site.half-.192),site.seat,0,(rnd(62)-.5)*.25),colour,rnd(63)<.55);
      tag(sink,mark,TAG.cloth);
      return type;
    }
    case 'memorial':
    case 'cross':
      votive(local(side*(f.k==='cross' ? .225 : .39),f.k==='cross' ? .28 : .22,.34),
        rnd(64)<.74 ? 0x9e2523 : 0xe7d5b6);
      return 'votive';
    case 'cabinet': {
      const {x:a,y:b,z:c,w,height}=cabinet;
      const bias=Math.max(.006,1.35*2**(Math.floor(Math.log2(Math.max(1,Math.abs(a),Math.abs(c))))-23));
      const [px,pz]=at(a,c,h,side*(w/2-.031+bias),0);
      flyer(frame(sink,col,px,b+height*.618,pz,h+side*Math.PI/2),colour,bias);
      return 'flyer';
    }
  }
}

export function bowl({ring},colour) {
  ring(0,-.008,0,.018,.148,.148,9,0x343630);
  ring(0,.01,0,.078,.147,.122,9,colour);
  ring(0,.088,0,.012,.125,.12,9,0xbec5c2,1);
  ring(0,.1,0,.003,.1,.1,9,0x638d99,1);
}

export function crate({block,ring,face},colour) {
  block(0,-.008,0,.398,.216,.269,colour);
  block(0,.207,0,.369,.004,.235,0x21281e);
  for(const s of [-1,1]) {
    const z=s*.146;
    const slot=(x,y,w,t,c)=>face([x-s*w,y,z],[x+s*w,y,z],[x+s*w,y+t,z],[x-s*w,y+t,z],c);
    slot(0,.136,.065,.033,0x19231e);
    for(let i=-1;i<=1;i++) {
      const u=i*.119;
      slot(u,.011,.042,.085,0x273b31);
      ring(u,.208,s*.057,.058,.032,.018,5,0x463624);
      ring(u,.266,s*.057,.027,.018,.017,5,0x342618,1);
    }
    block(s*.201,.136,0,.011,.036,.105,0x19231e);
  }
}
