import { buffet } from './bistro.js';
import { sides, rubber, steel, charcoal } from './geometry.js';

const white=0xffffff, ivory=0xe1e0dc, alloy=0xb1bfc5, wood=0xb58156, ink=0x203855, amber=0xffd669;
const styles = {
  // cushion, head pad, back shell, table, aisle, light
  comfortjet:[0x1a64a1,0x243849,0xadb4b7,0xd4bda4,0x565659,0xfff0d7],
  railjet:[0x235397,0x3866a4,0x60666e,0xd5d3cf,0x514f48,0xe3f6ff],
  pendolino:[0x158ca5,0x2d3e4e,0x979fa2,0xdfdedd,0x485a6f,0xfff3d9],
  rychlik:[0x12558b,0x185885,0xc0c4c6,0xcab493,0x555c66,0xfff9dd],
  regiojet:[0x363844,0xffc732,0x282e35,0xa37252,0x48464a,0xffecc4],
};
export const lampColour = spec => styles[spec.family][5];
export const stripOffset = spec => spec.family==='regiojet' ? 0 : spec.family==='pendolino' ? .245 : .51;

function chair(k,s,x,z,f,first) {
  const {seats:b} = k;
  const reg=s.family==='regiojet', pend=s.family==='pendolino', comfort=s.family==='comfortjet';
  const [seat,pad,shell]=styles[s.family];
  const cloth=first && !reg ? (pend ? 0x6a3648 : comfort?0x383e49:0x644338) : seat;
  const w = first?0.234:0.215, h = reg ? 1.49:pend?1.39:1.425;
  // Sweep the tapered bolsters around a recessed, inclined backrest.
  const row = (y,a,d,r) => [[x+f*(a-0.042),y,z-r],[x+f*a,y,z-r+0.046],
    [x+f*a,y,z+r-0.046],[x+f*(a-0.042),y,z+r],[x+f*d,y,z+r],[x+f*d,y,z-r]];
  const base=row(0.52,0.12,0.246,w-0.01), waist=row(0.927,0.135,0.265,w-0.012);
  const shoulder=row(h-0.08,0.18,0.299,w), head=row(h,0.205,0.29,w-0.049);
  b.strip(cloth,base,waist,true);
  b.strip(cloth,waist,shoulder,true);
  b.strip(cloth,shoulder,head,true);
  b.face(cloth,head[0],head[3],head[4],head[5]);
  b.face(cloth,head[0],head[1],head[2],head[3]);
  b.box(x+0.273*f,0.924,z,0.053,0.758,w*1.95,shell,-f*0.066);
  b.box(x,0.489,z,0.539,0.095,w*1.96,shell);
  b.box(x-0.036*f,0.553,z,0.472,0.143,w*1.93,cloth,-f*0.041);
  b.box(x-0.265*f,0.531,z,0.059,0.114,w*1.85,cloth,f*0.19);
  const color=first&&!reg?0xdddad3:pad;
  // The head support wraps around the top on the leather seats.
  // A cloth cover carries the service mark on RegioJet and railjet.
  const padWidth=reg?0.215:comfort?0.201:pend?0.149:0.131;
  const front=reg?0.011:0.085;
  const section=(z0,inset) => [
    [x+f*(front+0.03+inset),h-0.207+inset,z0],
    [x+f*(front+inset),h-0.162,z0],
    [x+f*(front+0.008+inset),h-0.029,z0],
    [x+f*(front+0.055+inset),h+0.008-inset,z0],
    [x+f*0.246,h+0.008-inset,z0],
    [x+f*0.232,h-0.207+inset,z0],
  ];
  const fabric=reg?0x282935:color;
  b.strip(fabric,section(z-padWidth+0.027,0),section(z+padWidth-0.027,0),true);
  for(const t of sides) {
    const cap=section(z+t*padWidth,0.023);
    b.strip(fabric,section(z+t*(padWidth-0.027),0),cap,true);
    b.face(fabric,cap[0],cap[1],cap[2],cap[5]);
    b.face(fabric,cap[2],cap[3],cap[4],cap[5]);
  }
  if(reg) {
    b.strip(pad,section(z-0.101,-0.004),section(z+0.101,-0.004),true);
    k.labels.add('regio',x-0.003*f,h-0.139,z,0.139,0.028,white,-f,'x');
  } else if(s.family==='railjet') {
    k.labels.add('rail',x+0.078*f,h-0.084,z,0.113,0.024,0xc0ccd6,-f,'x');
  }
  if(pend) for(const t of sides) b.box(x+0.136*f,h-0.119,z+t*0.178,0.104,0.181,0.082,cloth);
  if (reg||pend) for(let j=0;j<3;j++)
    b.box(x+(0.119+j*0.006)*f,0.802+j*0.09,z,0.03,0.011,w*1.5,reg?0x242832:0x4ea4b7);
  if (comfort) {
    b.box(x+0.159*f,h-0.244,z,0.051,0.022,0.325,alloy);
    b.box(x+0.306*f,1.128,z,0.032,0.31,0.349,0x909ca3);
    b.box(x+0.329*f,1.252,z,0.026,0.033,0.078,charcoal);
  }
  b.box(x,0.745,z-Math.sign(z)*w,0.382,0.062,0.046,reg?rubber:charcoal);
  b.box(x+0.133*f,0.662,z-Math.sign(z)*w,0.05,0.131,0.047,steel);
}

function amenity(k,s,bay,i) {
  const {b,labels}=k, x=bay.centre;
  if(s.role==='bistro') return buffet(k,s,bay,i);
  for(const t of sides) {
    const z=t*1.166;
    for(const f of sides) b.box(x+f*bay.step*0.38,1.056,z,0.051,1.766,0.054,steel);
    b.box(x,1.911,z,0.77*bay.step,0.051,0.072,steel);
    if(s.role==='bike') {
      for(let j=0;j<4;j++) b.box(x+(j-1.5)*0.433,1.828,z-t*0.125,0.031,0.082,0.252,0x354851);
      b.box(x,0.22,z-t*0.168,1.949,0.062,0.341,0x7d858a);
    } else if (t===-1) {
      b.box(x,0.621,z,1.566,0.389,0.311,0x2586bf);
      b.box(x,1.357,z,1.011,0.595,0.1,0x284463);
      labels.add('INFO',x,1.357,z+0.063,0.508,0.191,ivory,1);
    }
  }
}

export function interior(k,s) {
  const {b,glow,labels} = k;
  const reg=s.family==='regiojet',pend=s.family==='pendolino',rail=s.family==='railjet',classic=s.family==='rychlik';
  const first=s.role==='first'||(s.role==='cab'&&!pend);
  const coupe=(reg && s.type!=='Bmpz') || (classic && !s.type.startsWith('Bpee'));
  const [,,shell,table,aisle,light]=styles[s.family];
  const l=s.cabB??s.back+0.23, r=s.cabF??s.front-0.23, w=s.width/2;
  const span=s.hi-s.lo, m=(s.hi+s.lo)/2;
  b.box((l+r)/2,2.746,0,r-l,0.103,s.width-0.05,ivory);
  b.box(m,0.164,0,span,0.01,0.935,aisle);
  for(const t of sides) {
    const z=t*(w-0.32);
    b.box(m,0.174,t*0.456,span,0.009,0.023,reg?wood:alloy);
    b.box(m,2.409,z,span,0.331,0.487,pend?0x344653:0xe9e9e3);
    b.box(m,2.318,z-t*0.255,span,0.127,0.057,0x4a535b);
    b.box(m,2.232,z-t*0.25,span,0.043,0.092,alloy);
    b.box(m,2.205,z,span,0.037,0.576,alloy);
    for (const {centre:x,step} of s.bays) {
      b.box(x-step*0.48,2.384,z,0.035,0.329,0.526,alloy);
      b.box(x,2.164,z,0.474,0.049,0.138,shell);
      for (const f of sides) glow.box(x+f*0.11,2.135,z,0.062,0.019,0.058,light);
      if (!reg) glow.box(x,2.661,t*stripOffset(s),step-(pend?0.026:0.265),0.066,pend?0.195:0.101,light);
    }
    if (!reg) b.box(m,2.669,t*stripOffset(s),span,0.051,0.226,alloy);
  }
  if(reg) glow.box(m,2.629,0,span,0.12,0.408,light);
  for (const f of sides) {
    const x=f>0?s.hi:s.lo;
    const sign = ({bistro:'JÍDELNÍ VŮZ',family:'RODINNÝ ODDÍL',bike:'KOLA  /  BIKES'})[s.role]
      ?? (reg?first?'RELAX':'STANDARD':first?'1. TŘÍDA':'2. TŘÍDA');
    for (const t of sides) {
      b.box(x,1.427,t*0.941,0.077,2.539,0.818,reg?wood:ivory);
      b.box(x-f*0.046,1.722,t*0.935,0.03,0.687,0.574,ink);
      labels.add(t>0?sign:'i     Wi-Fi     230 V',x-f*0.065,1.743,t*0.935,0.499,0.116,white,-f,'x');
    }
    b.box(x,2.454,0,0.082,0.453,1.108,reg?wood:ivory);
    b.box(x-0.056*f,2.437,0,0.072,0.352,0.897,ink);
    labels.add(sign,x-0.1*f,2.437,0,0.785,0.157,amber,-f,'x');
  }
  for(const [i,bay] of s.bays.entries()){
    if(bay.space) { amenity(k,s,bay,i); continue; }
    const x=bay.centre;
    for (const t of sides) {
      if(coupe && i>0) {
        b.box(x-bay.step/2,1.349,t*0.95,0.034,2.38,0.805,reg?wood:0xbfc6c9);
        b.box(x-bay.step/2,1.359,t*0.546,0.061,2.383,0.051,alloy);
        b.box(x-bay.step/2,1.871,t*0.519,0.098,0.138,0.014,charcoal);
        b.box(x-bay.step/2,1.883,t*0.509,0.077,0.062,0.008,ivory);
      }
      for(const f of sides){
        const sx=x+0.84*f;
        const single=first&&t<0;
        b.box(sx,0.31,t*0.921,0.245,0.301,0.097,0x565a5d);
        b.box(sx,0.409,t*0.874,0.28,0.073,single?0.596:0.857,steel);
        chair(k,s,sx,t*1.07,f,first);
        if(!single) chair(k,s,sx,t*0.61,f,first);
      }
      const top=rail?0.918:0.884;
      b.box(x,top,t*0.935,0.627,0.057,0.739,table);
      b.box(x,top-0.042,t*0.935,0.631,0.028,0.736,steel);
      b.box(x,0.487,t*1.146,0.071,0.626,0.108,charcoal);
      b.box(x,0.973,t*1.294,0.256,0.119,0.036,0x45535d);
    }
  }
}
