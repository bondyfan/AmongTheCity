// The Strakonice wood portal is the reference for the modern type. At
// Poděbradská the centre has a much taller glazed lobby under a steel sail.
// All dimensions are fitted to the chosen wall and use the real door axis.
import { K } from '../../landmarkskit.js';
import { Frame } from '../../landmarksframe.js';
import { signBrand,signQuad } from '../signs.js';

const graphite=0x232b34,lime=0x87ce35,steel=0xa7b0b3;
export function albertFacade(kit,F,s,ctx) {
  const {chain,spots:{canopy:c,bay,hours},hF:top,floor:fl}=s;
  const broad=chain.branch==='podebradska',hyper=chain.kind==='hyper';
  const base=top-chain.arch.bandH, stripe=base+chain.arch.bandH*.45;
  const box=(colour,u0,u1,v0,v1,y0,y1,kind=K.metal,glow=0)=>{
    kit.set(colour,kind);kit.gl=glow;
    F.box(u0,u1,v0,v1,y0,y1,null,true,true);
    kit.gl=0;
  };
  const sign=(frame,id,x,v,y,w,h,face=1)=>{
    const [a,b]=frame.xz(x,v);
    signQuad(ctx?.marks,signBrand(chain,id),a,b,kit.ground+y,w,h,frame.nx*face,frame.nz*face);
  };

  // Recessed expansion joints, parapet cap and lime line continue around
  // front returns. Keep these single-sided strips in the worker's wall batch.
  let flank=false;
  for(const e of s.edges) {
    if(e.len<1 || e.role==='back')continue;
    const B=new Frame(kit,(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2,e.mx,e.mz);
    const half=e.len*.5;
    kit.set(steel,K.metal);
    B.face('f',-half,half,0,.033,top-.095,top);
    kit.set(lime,K.metal);kit.gl=.29;
    B.face('f',-half,half,0,.036,stripe-.079,stripe+.079);
    kit.set(0x191f28,K.metal);
    B.face('f',-half,half,0,.025,base,base+.09);
    for(let i=1,n=Math.ceil(e.len/2.5);i<n;i++) {
      const u=e.len*i/n-half;
      B.face('f',u-.014,u+.014,0,.021,base+.09,top-.095);
    }
    if(!flank && e.role!=='front' && e.len>6) {
      const w=Math.min(e.len-.9,hyper?6.2:5.4);
      kit.set(graphite,K.metal);
      B.box(-w/2-.07,w/2+.07,.03,.18,base-.87,base+.87);
      sign(B,'band',0,.211,base,w,w/4);
      flank=true;
    }
  }

  const half=Math.min(c.u1-.12,hyper?4.7:3.85);
  const ceiling=broad?top-.54:fl+3.12;
  const opening=Math.min(half-.16,s.door.w/2+.88);
  if(!broad) {
    const cap=top+.32;
    box(0x795437,-half,half,.02,.29,ceiling,cap,K.wood);
    for(const dir of [-1,1]) {
      const centre=dir*(opening+half)/2, w=(half-opening)/2;
      box(0x775332,centre-w,centre+w,.02,.29,-.15,ceiling,K.wood);
      box(0x42494b,centre-w,centre+w,.29,.34,-.16,fl+.25);
    }
    // Individual timber courses, including the two jambs, proud of the
    // shadow lines. Nothing crosses the tracked opening.
    const n=Math.max(2,Math.round((cap-ceiling)/.4));
    for(let i=0;i<n;i++) {
      const y=ceiling+(cap-ceiling)*i/n;
      for(let j=0;j<4;j++) {
        const u=(j*.5-1)*half;
        box([0xcc935f,0xbf8656,0xc78e57][(i+j*2)%3],u+.011,u+.5*half-.011,.282,.31,y+.012,y+(cap-ceiling)/n-.012,K.wood);
      }
    }
    for(let i=0;i<7;i++)for(const d of [-1,1]) {
      const u=d*(half+opening)/2, w=(half-opening)/2-.012;
      const y=fl+.25+i*(ceiling-fl-.25)/7;
      box(i%2?0xc68a54:0xd19a62,u-w,u+w,.286,.319,y+.012,y+(ceiling-fl-.25)/7-.012,K.wood);
    }
    box(graphite,-half-.04,half+.04,0,.36,cap,cap+.07);
    const size=Math.min(cap-ceiling-.5,2*half-.22);
    const mid=(ceiling+cap)/2+.05;
    box(0xf5f6f1,-size/2,size/2,.32,.49,mid-size/2,mid+size/2);
    // Two landscape slots preserve the vertical resolution of the artwork
    // on a square light box, even when the atlas is mipmapped from far away.
    sign(F,'portrait',0,.52,mid+.18*size,size,.64*size);
    sign(F,hyper?'hyper':'super',0,.52,mid-.32*size,size,.36*size);
  } else {
    // Suspended sign on the glazing, below the leading edge of the canopy.
    box(0xeff4f4,-2.62,2.62,.07,.29,fl+2.86,fl+4.22);
    sign(F,'lobby',0,.32,fl+3.54,5.21,1.31);
    for(const u of [-2.32,2.32])box(steel,u-.026,u+.026,.1,.17,fl+4.22,ceiling);
  }

  // The posts must never be in the middle of the approach. A compact
  // portal is cantilevered, the large one carried outside the door lane.
  box(broad?0x89969f:0x91abb3,c.u0,c.u1,.07,c.d,ceiling,ceiling+.12);
  box(0x414c52,c.u0,c.u1,c.d,c.d+.09,ceiling-.12,ceiling+.15);
  for(let i=0,n=Math.ceil((c.u1-c.u0)/(broad?.72:1.28));i<=n;i++) {
    const u=c.u0+(c.u1-c.u0)*i/n;
    box(steel,u-.038,u+.038,.16,c.d,ceiling-.14,ceiling);
  }
  for(const d of [-1,1]) {
    const u=d*(c.u1-.46);
    if(broad) {
      kit.set(steel,K.metal);
      kit.lathe(...F.xz(u,c.d-.36),[[.16,-.32],[.125,ceiling]],10);
      box(graphite,u-.12,u+.12,.14,c.d,ceiling-.27,ceiling-.14);
    }
    const a=d*c.u1*.43;
    box(0xffefd7,a-.81,a+.81,.85,.98,ceiling-.17,ceiling-.143,K.plaster,1);
  }
  // Motor, photocell, safety stripes on the stationary panes and push rail.
  const dw=s.door.w/2;
  box(0x252f35,-dw-.15,dw+.15,.05,.22,fl+2.51,fl+2.72);
  box(0x111515,-.16,.16,.22,.33,fl+2.49,fl+2.62);
  for(const seg of s.segs)if(seg.edge===s.front.i && seg.kind==='glass') {
    const [a,b]=[F.local(...seg.a)[0],F.local(...seg.b)[0]].sort((x,y)=>x-y);
    kit.set(lime,K.metal);
    F.face('f',a,b,0,.021,fl+1.23,fl+1.29);
    kit.set(steel,K.metal);
    F.face('f',a,b,0,.028,fl+.12,fl+.25);
  }
  const hu=hours.u;
  if(Math.abs(hu)+.34<s.uR) {
    box(graphite,hu-.34,hu+.34,.06,.36,fl+1.02,fl+1.87);
    sign(F,'hours',hu,.384,fl+1.445,.65,.81);
  }
  const hw=Math.min(2.46,(s.uR-half-.54)/2);
  if(hw>1.16) {
    const u=broad?-c.u1-hw-.29:half+hw+.29;
    sign(F,'open'+chain.hours[1],u,.11,stripe,hw*2,hw*.48);
  } else sign(F,'open'+chain.hours[1],0,c.d+.12,ceiling,1.85,.29);

  if(bay) {
    const {u0,u1,v0,v1}=bay;
    box(0x7d8483,u0-.06,u1+.06,v0-.03,v1+.25,-.24,.083,K.paving);
    for(const u of [u0,u1])for(const v of [v0,v1]) {
      box(steel,u-.035,u+.035,v-.04,v+.04,.07,2.19);
    }
    box(0x738a91,u0-.1,u1+.1,v0-.12,v1+.16,2.19,2.27);
    box(graphite,u0-.1,u1+.1,v1+.16,v1+.22,2.02,2.27);
    box(lime,u0-.1,u1+.1,v1+.22,v1+.25,2.04,2.09);
    sign(F,'band',(u0+u1)/2,v1+.27,2.165,1.14,.285);
  }
  if(!flank && !bay)sign(F,'band',0,.34,top-.038,.78,.195);
  // A double-sided light box on the blind side, still within this facade.
  if(s.uR>8) {
    const {u,v}=s.spots.totem, h=hyper?7.4:5.4, w=hyper?1.18:.91;
    box(graphite,u-.24,u+.24,v-.14,v+.14,-.3,h-w);
    box(steel,u-w-.04,u+w+.04,v-.18,v+.18,h-w-.04,h+w+.04);
    for(const d of [-1,1]) {
      sign(F,'portrait',u,v+d*.21,h+.36*w,w*2,w*1.28,d);
      sign(F,hyper?'hyper':'super',u,v+d*.21,h-.64*w,w*2,w*.72,d);
    }
  }
}
