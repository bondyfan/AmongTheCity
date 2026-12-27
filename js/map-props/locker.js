import { part } from '../propkit.js';
import { SURF } from '../surfaces.js';
import { LAYER_Y } from '../config.js';
import { lockerSite } from './locker-site.js';

// Powder coats, doors and fascia. Keep the network colour on end returns
// too, so different banks are recognisable from along the pavement.
const palettes=[
  [0xc72d2b,0xe3e1dc,0xc32a26], [0x73ad31,0xb6bfbf,0x285e93],
  [0x145383,0xf5c54c,0x14487a], [0x192f66,0xe6e6e2,0x193578],
  [0xb8223d,0x494d50,0x952035], [0x167a80,0xd4d8d1,0x24414a],
];
function finish(meta,rnd) {
  const name=meta?.operator||meta?.name||'';
  const i=/zásilkov|packeta|z.box/i.test(name) ? 0 : /alza/i.test(name) ? 1 :
    /ppl|balíkovna/i.test(name) ? 2 : /gls/i.test(name) ? 3 : /dpd/i.test(name) ? 4 :
    Math.floor(rnd(2)*palettes.length)%palettes.length;
  return palettes[i];
}

// Vertical subdivisions sum to the same usable height. Large parcels at
// the bottom, narrow envelopes together, a few tall slots at shoulder level.
const rows=[[.48,.33,.23,.17,.17,.23],[.41,.4,.27,.27,.26],[.53,.32,.32,.22,.22],
  [.4,.31,.18,.18,.18,.18,.18]];
const wide=[[.44,.285,.295,.25,.34],[.44,.405,.405,.36]];

export function draw(sink,x,y,z,h,col,deco,rnd,plaza,f,cell,terrain) {
  const measured=parseFloat(String(f?.meta?.width).replace(',','.'));
  const preferred=measured>=1.53 && measured<=4.2 ? measured :
    (f?.meta?.operator?.startsWith('Alza') ? [2.67,3.17,3.66] : [2.14,2.67,3.17])[Math.floor(rnd(0)*3)%3];
  const site=lockerSite(x,y,z,h,f,cell,terrain,preferred);
  if (!site) return;
  ({x,y,z,h}=site);
  const {w,foot}=site, [trim,door,fascia]=finish(f?.meta,rnd);
  const c=Math.cos(h), s=Math.sin(h);
  const pt=(u,b,v)=>[x+u*c+v*s,y+b,z-u*s+v*c];
  const block=(u,b,v,width,hh,d,hex,bottom=false)=>
    part(sink,x,y+b,z,h,u,v,width,hh,d,...col(hex),bottom);
  const face=(u,b,v,width,t,hex)=>sink.quad(...pt(u-width/2,b,v),...pt(u+width/2,b,v),
    ...pt(u+width/2,b+t,v),...pt(u-width/2,b+t,v),...col(hex));
  // The concrete footing follows the low corner while the sill stays level.
  block(0,foot-y,0,w-.07,y-foot+.087,.73,0x88877f);
  if (site.pad) {
    sink.at(SURF.pavers);
    // Clear the mapped turf, staying below paved areas and the steel sill.
    block(0,-.12,.78,w-.26,.12+LAYER_Y.green+.025,.91,0xaaa79f);
  }
  sink.at(SURF.paint);
  block(0,.085,0,w-.12,.095,.655,0x34383b);
  block(0,.175,-.025,w-.07,1.688,.685,0x232b30,true);
  block(0,.164,0,w-.03,.038,.763,0x495056);
  for (const sign of [-1,1]) {
    block(sign*(w/2-.052),.177,0,.056,1.692,.751,trim,true);
    block(sign*(w/2-.088),.187,.35,.028,1.65,.046,0x33373b);
  }
  block(0,1.835,.003,w-.046,.18,.765,fascia,true);
  block(0,2.015,.026,w,.048,.826,0x363e45,true);
  block(0,2.015,.434,w,.041,.018,trim);
  // Raised doors on the dark steel chassis. Mark the latch end of each
  // with an inset catch and a short inventory tab instead of a painted grid.
  const n=Math.max(3,Math.round((w-.18)/.5)), pitch=(w-.18)/n;
  const consoleIndex=Math.floor((n-1)*(.35+.3*rnd(3)));
  const pair=n>=4 && rnd(4)<.8 ? n-2 : -1;
  const offset=pitch>.45 ? .056 : .027;
  let u=0;
  const panel=(u,b,width,hh,hex,side)=>{
    block(u,b+.009,.338,width-.018,hh-.017,.043,hex,true);
    const latch=u+side*(width*.5-.056);
    face(latch,b+hh*.52,.378,.043,.017,0x374149);
    face(u-side*(width*.5-.067),b+hh-.046,.378,.06,.021,0xecebe0);
  };
  let edge=-(w-.18)/2;
  for (let i=0;i<n;i++) {
    const width=i===0 ? pitch+offset : i===n-1 ? pitch-offset : pitch;
    const center=edge+width/2;
    edge+=width;
    // Folded removable backs, with louvres behind the electronics.
    block(center,.195,-.374,width-.014,1.628,.024,0x535f68);
    if (i===consoleIndex) {
      u=center;
      for (let j=0;j<4;j++) block(u,1.39+j*.055,-.397,.26,.022,.03,0x2d3539,true);
      panel(u,.208,width,.385,trim,1);
      panel(u,.593,width,.274,trim,1);
      block(u,.874,.343,width-.017,.776,.069,trim,true);
      panel(u,1.65,width,.169,trim,1);
      continue;
    }
    const joined=pair>=0 && i>=pair;
    const heights=joined ? wide[i-pair] : rows[Math.floor(rnd(11+i)*rows.length)%rows.length];
    let b=.208;
    for (const [j,hh] of heights.entries()) {
      if (joined && !j) {
        if (i===pair) panel(center+(pitch-offset)/2,b,width+pitch-offset,hh,door,-1);
      } else panel(center,b,width,hh,door,i<consoleIndex?1:-1);
      b+=hh;
    }
  }
  // Hood, LCD, barcode window, numeric keypad and a small service lock.
  block(u,1.07,.39,.344,.422,.061,0x252c32,true);
  block(u,1.49,.403,.368,.027,.117,0x454c50,true);
  if (deco?.panel) {
    deco.panel('lockerScreen',...pt(u,1.341,.435),.279,.215,s,c);
    deco.panel('lockerLabel',...pt(0,1.925,.401),.975,.156,s,c);
  } else face(u,1.234,.435,.279,.215,0x3da7ca);
  face(u-.076,1.116,.438,.117,.075,0x0d1318);
  face(u-.076,1.148,.451,.084,.013,0x69edc1);
  for (let i=-1;i<=1;i++) for (let j=0;j<4;j++)
    face(u+.072+i*.032,1.096+j*.029,.438,.023,.02,0xc1c6c7);
  block(u,1.025,.411,.345,.033,.098,0x596066,true);
  face(u,.939,.395,.039,.037,0xbac0c3);
  sink.at(SURF.concrete);
}
