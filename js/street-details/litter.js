import { at } from '../propkit.js';
import { clear, footing } from './ground.js';
import { frame, tag, TAG } from './kit.js';

// Non-concentric rings give the sack a heavy foot, a slouch and creases
// which converge on the tie. The little free end is pinched below a fan.
function sack({P,ring,block},sink,col,rnd) {
  const skew=(rnd(84)-.5)*.11;
  let prev;
  for(const [a,r,shift] of [[-.013,.147,0],[.117,.21,.01],[.272,.174,skew],[.378,.031,skew]]) {
    const row=[];
    for(let i=0;i<10;i++) {
      const t=i*Math.PI/5, d=r*(.91+.14*rnd(86+i));
      row.push(P(shift+Math.cos(t)*d,a+Math.sin(3*t)*r*.082,Math.sin(t)*d*.86));
    }
    if(prev) for(let i=0;i<10;i++) {
      const j=(i+1)%10;
      sink.quad(...prev[j],...prev[i],...row[i],...row[j],...col(i%2 ? 0x23272b : 0x31373c));
    }
    prev=row;
  }
  ring(skew,.37,0,.026,.041,.039,6,0x151819,1);
  block(skew+.021,.379,.016,.083,.019,.033,0x817965,.45);
  ring(skew,.395,0,.057,.024,.069,6,0x303337,1);
}

function boxes({block,tile}) {
  block(0,-.008,0,.445,.024,.287,0x946034,.11);
  block(.009,.015,0,.417,.019,.263,0xc18a51,-.076);
  block(0,.033,.016,.425,.014,.194,0xb4804c);
  tile(0,.051,.016,.041,.192,0xd1ae76);
  tile(-.135,.051,.048,.082,.062,0xe5dcc4);
  tile(-.135,.055,.042,.062,.015,0x6a5548);
  tile(.13,.051,.016,.007,.194,0x69402c);
}

// A crushed bottle lying on its side. Keep a flattened middle and a
// coloured screw top readable at the coarser Prague coordinate precision.
function bottle({P},sink,col,blue) {
  let prev;
  for (const [u,a,r,hue] of [[-.133,.038,.033],[-.103,.04,.045,0x95bfb9],
    [-.055,.043,.039,0xb8ded9],[.014,.028,.029,blue?0x297297:0x498c53],
    [.061,.037,.04,0x92bab7],[.102,.038,.016,0xb6dbd8],[.127,.038,.017,blue?0x154787:0xc03723]]) {
    const row=[];
    for(let i=0;i<6;i++) {
      const t=(i+.5)*Math.PI/3;
      row.push(P(u,a+Math.cos(t)*r,Math.sin(t)*r));
    }
    for(let i=0;i<6;i++) {
      const j=(i+1)%6;
      if(prev) sink.quad(...prev[i],...prev[j],...row[j],...row[i],...col(hue));
      if(!prev || u===.127) sink.triFacing(...P(u,a,0),...row[i],...row[j],u,0,0,...col(hue??0x7daba5));
    }
    prev=row;
  }
}

export function cup({ring},colour) {
  ring(0,0,0,.036,.033,.039,6,0xe4d9c0);
  ring(0,.036,0,.071,.04,.046,6,colour);
  ring(0,.107,0,.016,.05,.047,6,0xf5ebd6,1);
}

function wrapper({face},sink,col,rnd) {
  const paper=rnd(102)<.52 ? 0xefe3c6 : 0xcf8932;
  face([-.066,.007,.036],[.008,.014,.04],[.008,.014,-.044],[-.059,.007,-.036],paper);
  face([-.031,.013,.036],[-.012,.015,.038],[-.012,.015,-.04],[-.031,.013,-.039],0x9e3024);
  const mark=sink.mark();
  face([.008,.014,.04],[.064,.029,.03],[.058,.032,-.041],[.008,.014,-.044],paper);
  // Only the loose edge lifts, in both the colour and shadow passes.
  if(rnd(103)<.42) {
    tag(sink,mark,TAG.paper);
    for(const i of [1,2,4]) sink.ln[mark/3*2+i*2]=1;
  }
}

const radii={sack:.225,boxes:.285,bottle:.145,cup:.067,wrapper:.085};
export function litter(site,ctx) {
  const {f,x,y,z,h,rnd,bin}=site;
  const row=f.k==='recycling' ? site.row : null;
  const {sink,col,cell,stand,floor}=ctx;
  const side=rnd(66)<.5 ? -1 : 1, near=rnd(67)<.68 ? 1 : -1;
  const k=rnd(68);
  const kind=row && k<.34 ? 'sack' : row && row.paper!=null && k<.72 ? 'boxes' :
    rnd(69)<.43 ? 'bottle' : rnd(70)<.57 ? 'cup' : 'wrapper';
  const compact=row?.compact;
  const u=kind==='boxes' ? row.paper : row ? row.offsets[Math.floor(rnd(71)*row.offsets.length)] : 0;
  let sample=bin?.sample;
  function place(type,offset,sign,drift,angle) {
    const r=radii[type];
    const v=row ? sign*((compact ? .28 : .59)+r+.018+rnd(72)*.045) : (bin?.offset??.15)+sign*.115;
    const lateral=row ? offset+drift : sign*((bin?.half??.212)+r+.032);
    const [a,b]=at(x,z,h,lateral,v);
    if (!clear(cell,floor?.city,f,a,b,r)) return;
    sample??=floor ? floor.near(x,z,stand) : (i,j)=>stand.heightAt(i,j);
    const level=footing(sample,a,b,r,y);
    if(level==null) return;
    const kit=frame(sink,col,a,level,b,h+angle);
    if(type==='sack') sack(kit,sink,col,rnd);
    if(type==='boxes') boxes(kit);
    if(type==='bottle') bottle(kit,sink,col,rnd(73)<.5);
    if(type==='cup') cup(kit,rnd(74)<.5 ? 0x963c29 : 0x366257);
    if(type==='wrapper') wrapper(kit,sink,col,rnd);
    return true;
  }
  // Alternate sides before giving up. A row is one site, regardless of
  // how many differently coloured bells were emitted.
  for(const sign of row ? [near,-near] : [side,-side]) {
    const drift=(rnd(75)-.5)*(compact ? .12 : .35);
    const angle=(rnd(76)-.5)*(kind==='boxes' ? .6 : 4.7);
    if(!place(kind,u,sign,drift,angle)) continue;
    if(row && rnd(77)<.46) {
      const second=kind!=='bottle' && rnd(78)<.32 ? 'bottle' : 'wrapper';
      const shift=(u===0 ? side : -Math.sign(u))*(radii[kind]+radii[second]+.086);
      place(second,u+shift,sign,drift,-angle+.4);
    }
    return kind;
  }
}
