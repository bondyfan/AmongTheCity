import { Batch, sides, rubber, steel, charcoal } from './geometry.js';
import { cab, cabLength } from './cab.js';
import { gold, regioVectron } from './regiojet.js';
import { running, buffers } from './gear.js';

const blue = 0x0080d1, navy = 0x153775, white = 0xe7ebeb, zinc = 0xc3cdd2;
const sun = 0xffce16, aqua = 0x00a7c7, window = 0x1b2c39;
const scheme = {
  // skirt, lower body, waistband, window field, upper side, roof, door
  comfortjet: [0xb3bdc6,white,navy,blue,white,navy,0x163378],
  railjet: [0xb9c3cf,white,navy,0x1b96d2,white,0x284d86,0x12356b],
  pendolino: [aqua,zinc,sun,0x35424f,aqua,0x454e5a,zinc],
  rychlik: [charcoal,white,white,0x1664ab,white,0x949fa7,0x174985],
  regiojet: [0x49494a,gold,gold,0x45474c,gold,0x65696e,gold],
};

function engine(k,s,l,r) {
  const {b,labels,far}=k, half=s.width/2;
  const eso=s.type==='362', rail=s.type==='1216';
  const base=eso||rail?0x1366b5:white;
  b.box(0,1.76,0,r-l,3.06,s.width,base);
  b.box(0,0.44,0,r-l+0.01,0.57,s.width+0.014,charcoal);
  for (const t of sides) {
    const z=t*half;
    if (eso||rail) b.box(0,1.04,z,r-l,0.62,0.038,eso?zinc:white);
    b.box(0,2.978,z,r-l,0.31,0.041,eso ? white:rail ? navy:blue);
    b.box(0,3.24,z,r-l,0.27,0.062,0x474f56);
    for (const f of sides) {
      const door=f*(r-0.44);
      b.box(door,1.73,z,0.813,2.331,0.052,rubber);
      b.box(door,1.73,z+t*0.026,0.76,2.263,0.032,base);
      b.box(door,2.43,z+t*0.055,0.51,0.703,0.03,window);
      if (far) continue;
      b.box(door,2.43,z+t*0.07,0.419,0.586,0.025,0x3c5965);
      b.box(door+0.251,1.655,z+t*0.064,0.17,0.053,0.04,steel);
      for (let j=0;j<3;j++) b.box(door,0.42-j*0.22,z-t*0.06,0.58,0.062,0.2,steel);
      if (eso) {
        b.box(f*2.7,2.49,z+t*0.018,3.48,0.81,0.034,charcoal);
        for (let j=0;j<12;j++) b.box(f*2.7,2.16+j*0.059,z+t*0.043,3.44,0.021,0.033,0x434d5a);
      }
    }
    if (far) continue;
    for (let j=0;j<30;j++) b.box((j-14.5)*0.328,3.25,z+t*0.034,0.29,0.169,0.023,0x232e39);
    if (eso) for (let j=0;j<9;j++) b.box(0,0.83+j*0.116,z+t*0.021,r-l-1.85,0.028,0.024,j<5?0x9ca5ae:0x155293);
    labels.add(eso?'symbol':'carrier',0,eso?2.45:2.08,z+t*0.05,
      eso?1.21:3.58,0.72,rail||eso?white:navy,t);
    labels.add('CZ-ČD   73 54   20-91    230   RIC   51 t',
      -2*t,0.49,z+t*0.038,2.7,0.13,white,t);
  }
  b.box(0,3.398,0,r-l,0.245,s.width-0.14,0x525d67);
}

function roof(k,s,l,r,h,paint) {
  const {b,far} = k, W=s.width/2, L=r-l, mid=(r+l)/2;
  const profile = [[2.69,0],[2.86,0.018],[3.02,0.066],[h-0.047,0.24],[h,0.48]];
  for (const t of sides) {
    const row = x => profile.map(([y,w])=>[x,y,t*(W-w)]);
    const a=row(l), c=row(r), reg=s.family==='regiojet';
    if(reg) {
      b.strip(gold,a.slice(0,3),c.slice(0,3));
      b.strip(paint,a.slice(2),c.slice(2));
    } else b.strip(paint,a,c);
    if (far) continue;
    if (s.family!=='pendolino') for (let i=0;i<5;i++)
      b.box(mid,2.846+i*0.06,t*(W-0.007-i*0.018),L,0.029,0.035,reg&&i<3?gold:paint);
  }
  b.box(mid,h-0.055,0,L,0.109,s.width-0.92,paint);
  if (!far) {
    for (const f of sides) {
      const x=mid+f*(L*0.32);
      b.box(x,h+0.044,0,2.83,0.117,1.37,0x717e89);
      for (let j=0;j<11;j++) b.box(x+(j-5)*0.18,h+0.109,0,0.094,0.025,1.08,charcoal);
    }
  }
}

function endWall(k,s,f,h) {
  const {b,far,lamps} = k;
  const W=s.width/2, x=f*(s.front-0.24), closed=(f===1?s.cabF:s.cabB)!=null;
  const reg=s.family==='regiojet', color=reg?0x41444a:scheme[s.family][1];
  b.box(x,2.55,0,0.12,0.37,s.width-0.055,color);
  b.box(x,2.97,0,0.115,Math.min(0.525,(h-2.97)*2),s.width-0.23,scheme[s.family][5]);
  b.box(x,(h+3.1)/2,0,0.104,h-3.1,s.width-0.73,scheme[s.family][5]);
  if (closed) {
    b.box(x,1.34,0,0.1,2.46,1.3,reg?gold:0x636f78);
    if(reg) {
      b.box(x+f*.132,2.50,0,.24,.192,1.46,rubber);
      for(const t of sides) b.box(x+f*.132,1.266,t*.651,.24,2.34,.157,rubber);
    }
    b.box(x+0.07*f,1.75,0,0.05,0.74,0.74,window);
    buffers(b,f*s.front,f,far,null);
  } else {
    b.box(f*(s.front-0.053),0.073,0,0.68,0.18,1.29,charcoal);
    b.box(f*(s.front-0.053),2.436,0,0.58,0.2,1.44,charcoal);
  }
  for(const t of sides) {
    b.box(x,1.3,t*(W+0.575)/2,0.13,2.46,W-0.63,color);
    if (closed && (f>0?s.index===0:s.index===s.count-1)) {
      b.box(x+0.089*f,1.19,t*1.03,0.1,0.31,0.32,rubber);
      (lamps??b).disc(x+0.15*f,1.19,t*1.03,0.177,0.177,white,'x');
    } else if(!closed) {
      b.box(f*(s.front-0.13),1.25,t*0.697,0.44,2.31,0.169,rubber);
      if (!far) for (let j=0;j<4;j++) b.box(f*(s.front-0.09*j),1.25,t*0.708,0.045,2.31,0.2,0x40494d);
    }
  }
}

// Glazing occupies real holes. Small chamfers form the inner and outer
// gasket, with just one plane of glass so the passenger sees the platform.
function pane(k,x,y,z,w,h,t,classic,reg) {
  const {b,glass}=k;
  const ring=(a,r,d) => {
    const X=w/2-a, Y=h/2-a;
    return [[-X,-Y+r],[-X+r,-Y],[X-r,-Y],[X,-Y+r],[X,Y-r],[X-r,Y],[-X+r,Y],[-X,Y-r]]
      .map(([u,v])=>[x+u,y+v,z+t*d]);
  };
  b.strip(classic?steel:0x0d1b27,ring(-0.02,0.008,0.004),ring(0.026,0.081,0.017),true);
  b.strip(rubber,ring(0.026,0.081,0.017),ring(0.051,0.086,-0.084),true);
  glass.face(0x84a4b9,[x-w/2,y-h/2,z-0.035*t],[x+w/2,y-h/2,z-0.035*t],
    [x+w/2,y+h/2,z-0.035*t],[x-w/2,y+h/2,z-0.035*t],reg?[0,0,1,1]:null);
  if (classic) b.box(x,y+0.211,z-0.011*t,w-0.023,0.032,0.061,steel);
  b.box(x,y-h/2,z-0.093*t,w,0.061,0.158,0xbcc4c6);
}

function sidewall(k,s,t,l,r) {
  const {b,far,labels} = k, W=s.width/2, z=t*W;
  const [skirt,lower,stripe,band,top,,door] = scheme[s.family];
  const pend=s.family==='pendolino', reg=s.family==='regiojet', classic=s.family==='rychlik';
  const first = s.role==='first'||(s.role==='cab' && !pend);
  const winBottom = pend?1.34:1.209, winTop=pend?2.19:reg?2.325:2.25;
  const hem=reg?.206:.4;
  const basalt = classic||reg?band:0x172636;
  const panel=(a,c,y,Y,color) => {
    if(c-a>0.0001) b.box((a+c)/2,(y+Y)/2,z-t*0.045,c-a,Y-y,0.09,color);
  };
  let a=l;
  for (const doorX of [...s.doors,r+0.75]) {
    const c=doorX-0.75;
    panel(a,c,0.12,hem,skirt);
    panel(a,c,hem,1.036,lower);
    panel(a,c,1.036,1.123,stripe);
    panel(a,c,1.123,winBottom,band);
    panel(a,c,winTop,2.58,band);
    panel(a,c,2.58,2.72,first&&!reg?sun:top);
    if(pend) b.box((a+c)/2,2.524,z,c-a,0.132,0.026,aqua);
    const start=Math.max(s.lo,a), stop=Math.min(s.hi,c);
    if (stop-start<1) panel(a,c,winBottom,winTop,band);
    else {
      panel(a,start,winBottom,winTop,band);
      panel(stop,c,winBottom,winTop,band);
      if (far&&reg) {
        panel(start,stop,winBottom,winTop,band);
        for(const {centre,step} of s.bays) {
          const x=step/2-.34, Z=z+t*.016;
          k.glass.face(0x84a4b9,[centre-x,winBottom,Z],[centre+x,winBottom,Z],
            [centre+x,winTop,Z],[centre-x,winTop,Z],[0,0,1,1]);
        }
      } else if (far) panel(start,stop,winBottom,winTop,window);
      else {
        const n = classic||reg||pend ? s.bays.length : Math.round((stop-start)/1.9);
        const step=(stop-start)/n, gap=classic?0.77:reg?.61:pend?0.52:0.17;
        for(let j=0;j<n;j++){
          const x=start+(j+0.5)*step;
          const opaque = s.role==='bistro' && t<0 && j<2;
          const w=step-gap;
          panel(x-step/2,x-w/2,winBottom,winTop,basalt);
          panel(x+w/2,x+step/2,winBottom,winTop,basalt);
          if (opaque) panel(x-w/2,x+w/2,winBottom,winTop,band);
          else pane(k,x,(winTop+winBottom)/2,z,w,winTop-winBottom,t,classic,reg);
        }
      }
    }
    if (!far) {
      b.box((a+c)/2,0.681,z-t*0.099,c-a,1.01,0.026,0xe2dfd7);
      b.box((a+c)/2,2.45,z-t*0.098,c-a,0.397,0.025,0xdedfdc);
    }
    if(doorX<r) {
      if(far) {
        panel(c,doorX+0.75,0.13,2.706,door);
        if(reg) {
          b.box(doorX,1.851,z,1.49,1.455,.025,0x64686e);
          b.box(doorX,1.785,z,.755,1.16,.048,window);
        }
      }
      else {
        for(const f of sides) {
          b.box(doorX+f*0.758,1.43,z-t*0.069,0.049,2.52,0.168,rubber);
          b.rod([doorX+0.84*f,0.61,z-0.23*t],[doorX+0.84*f,2.08,z-0.23*t],0.042,steel);
          for (const y of [0.61,2.08]) b.box(doorX+0.84*f,y,z-0.158*t,0.043,0.043,0.142,steel);
        }
        b.box(doorX,2.656,z-t*0.05,1.49,0.121,0.101,top);
        b.box(doorX-0.89,1.29,z+t*0.023,0.111,0.223,0.043,steel);
        b.disc(doorX-0.89,1.31,z+t*0.052,0.079,0.079,0x50c47f);
        labels.add(first?'1':'2',doorX+0.925,2.382,z+t*0.014,0.221,0.32,reg?white:0xffffff,t);
      }
    }
    a=doorX+0.75;
  }
  if (far) return;
  const mid=(s.hi+s.lo)/2;
  const name={comfortjet:'comfort',railjet:'rail',regiojet:'regio',pendolino:'pendolino',rychlik:'carrier'}[s.family];
  labels.add(name,mid+t*(reg?5.85:-3.1),reg?.692:.743,z+t*.023,reg?2.31:2.49,reg?.324:.413,reg?white:navy,t);
  if(reg){
    b.box(-t*3.01,.687,z+t*.012,1.02,.456,.023,0xd78d1b);
    for(let i=0;i<7;i++) b.box(-t*3.01,.502+i*.059,z+t*.026,.99,.032,.025,0xffcb43);
  }
  if(!reg && !classic) labels.add('carrier',mid+t*3.1,0.74,z+t*0.022,2.19,0.381,navy,t);
  if(s.role==='bistro') labels.add('RESTAURANT',mid,0.734,z+t*0.021,2.81,0.251,0x913033,t);
  labels.add(reg?'CZ-RJ   61 81   19-90    200   RIC':'CZ-ČD   73 54   20-91    230   RIC   51 t',
    mid,reg?.31:.474,z+t*0.024,2.72,0.135,charcoal,t);
  if(!classic) {
    const L=s.bogie*2-4.1;
    b.box(s.mid,-0.041,t*(W-0.14),L,0.421,0.21,skirt);
    for(let i=0;i<6;i++) b.box(s.mid+(i-2.5)*L/6,-0.045,t*(W-0.029),L/6-0.027,0.354,0.04,skirt);
    for(let j=0;j<5;j++) b.box(s.mid+3.21,-0.175+j*0.058,t*(W-0.003),1.22,0.028,0.023,charcoal);
  }
}

export function boarding(s,t) {
  const leaf = new Batch(), step = new Batch(), z=t*(s.width/2-0.037), door=scheme[s.family][6];
  const reg=s.family==='regiojet';
  leaf.box(0,1.394,z,1.5,2.464,0.085,door);
  if(reg){
    leaf.box(0,1.852,z+t*.046,1.494,1.456,.01,0x656971);
    leaf.box(0,.224,z+t*.046,1.494,.122,.01,steel);
  }
  for (const g of sides) {
    leaf.box(0,reg?1.785:1.616,z+g*0.05,reg?.759:.621,reg?1.166:1.263,.029,rubber);
    leaf.box(0,reg?1.785:1.616,z+g*0.068,reg?.667:.515,reg?1.074:1.167,.021,reg?0x33444d:0x405a68);
    if(!reg) leaf.box(0,0.26,z+g*0.048,1.48,0.057,0.021,sun);
    leaf.box(0.533,reg?.923:1.3,z+g*0.061,0.064,reg?.24:.515,0.05,steel);
  }
  for(let i=0;i<4;i++) {
    step.box(0,-0.055-i*0.2,t*(1.5+i*0.28),1.46,0.17,0.423,0x666e74);
    step.box(0,0.028-i*0.2,t*(1.655+i*0.28),1.46,0.021,0.048,sun);
  }
  return {leaf:leaf.finish(),step:step.finish()};
}

export function shell(k,s) {
  const {b,far}=k, h=s.family==='pendolino' ? 3.14:3.53;
  const front=!s.passenger || s.role==='cab' && !s.index;
  const rear=!s.passenger || s.role==='cab' && !!s.index;
  const l=s.back+(rear?cabLength(s):0.19), r=s.front-(front?cabLength(s):0.19);
  running(b,s,far,h);
  if(s.type==='193') return regioVectron(k,s);
  if(front) cab({...k,lamps:s.index?null:k.lamps,high:s.index?null:k.high},s,1);
  if(rear) cab({...k,lamps:s.index===s.count-1?k.lamps:null,high:s.index===s.count-1?k.high:null},s,-1);
  if(!s.passenger) return engine(k,s,l,r);
  if (!front) endWall(k,s,1,h);
  if (!rear) endWall(k,s,-1,h);
  b.box((l+r)/2,0.036,0,r-l,0.258,s.width-0.105,0x535960);
  roof(k,s,l,r,h,scheme[s.family][5]);
  for(const t of sides) sidewall(k,s,t,l,r);
}
