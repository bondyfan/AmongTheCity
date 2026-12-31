import { sides, rubber, steel, charcoal } from './geometry.js';

function bogie(b, x, loco) {
  const r = loco ? 0.59 : 0.378, y = r-0.6;
  b.box(x,y+0.12,0,3.35,0.28,1.56,rubber);
  for (const s of sides) {
    const z = s*1.04;
    b.box(x,y+0.09,z,3.15,0.19,0.17,charcoal);
    for (const a of sides) {
      const X = x+a*(loco ? 1.47 : 1.24);
      const rim = d => Array.from({length:16},(_,i) => [X+r*Math.cos(i*Math.PI/8), y+r*Math.sin(i*Math.PI/8), s*d]);
      b.strip(steel,rim(0.68),rim(0.84),true);
      b.disc(X,y,s*0.84,2*r,2*r,0x596068,'z',16);
      b.disc(X,y,s*0.85,1.66*r,1.66*r,0x242c34);
      b.disc(X,y,s*0.86,r,r,steel);
      b.box(X,y,z,0.34,0.32,0.3,0x47535d);
      b.disc(X,y,s*1.2,0.23,0.23,0x879497);
      b.disc(X,y,s*1.21,0.14,0.14,charcoal);
      for (let j=0;j<4;j++) b.box(x+a*0.65,y+0.12+j*0.067,z,0.27,0.048,0.26,j%2 ? 0x505960 : rubber);
      b.rod([X,y-0.03,s*1.17],[x+a*0.52,y+0.24,s*1.17],0.07,0x71777d);
    }
    b.box(x,y+0.06,s*1.14,0.7,0.22,0.2,0x252c33);
    b.box(x,y+0.06,s*1.245,0.38,0.095,0.018,0x68707a);
  }
}

function collector(b,x,dir,up,y,far) {
  const foot = y+0.17, elbow = foot+(up ? 0.84 : 0.12);
  const a = x+dir*(up ? 1.38 : 1.65), top = up ? 5.02 : elbow+0.08;
  const X = x-dir*0.26;
  for (const s of sides) {
    b.box(x,y+0.07,s*0.34,1.4,0.14,0.12,rubber);
    b.rod([x,foot,s*0.22],[a,elbow,0],0.084,0x983f32);
    b.rod([a,elbow,0],[X,top,s*0.37],0.047,charcoal);
    b.box(X+0.12*s,top,0,0.062,0.054,1.42,rubber);
    b.rod([X,top,s*0.69],[X,top-0.15,s*0.92],0.048,rubber);
    if (far) continue;
    b.rod([x+dir*0.32,foot,s*0.24],[a,elbow-0.1,0],0.045,steel);
    b.rod([a,elbow-0.1,0],[X,top-0.1,s*0.31],0.033,0x983f32);
    for (let i=0;i<5;i++) b.box(x-dir*0.9,y+0.04+i*0.05,s*0.39,0.16,0.03,0.16,0x814537);
  }
  b.box(a,elbow,0,0.15,0.12,0.22,steel);
}

export function running(b,s,far,roof) {
  const loco = !s.passenger;
  for (const d of sides) {
    const x = s.mid+d*s.bogie;
    if (far && s.family==='regiojet') {
      const r=loco?.59:.378;
      b.box(x,r-.51,0,3.42,.325,2.1,rubber);
      for(const t of sides) for(const end of sides){
        const hub=x+end*(loco?1.47:1.24);
        const rim=z=>Array.from({length:10},(_,i)=>[hub+r*Math.cos(i*Math.PI/5),
          r-.6+r*Math.sin(i*Math.PI/5),t*z]);
        b.strip(0x606468,rim(.68),rim(.84),true);
        b.disc(hub,r-.6,t*.84,2*r,2*r,charcoal,'z',10);
      }
    } else if (far) b.box(x,-0.16,0,3.55,0.77,2.1,charcoal);
    else bogie(b,x,loco);
  }
  const span = 2*s.bogie-4;
  b.box(s.mid,-0.04,0,span,0.57,2.24,0x353d43);
  if (!far) for (const d of sides) for (let i=0; i<4; i++) {
    const x = s.mid + span*(i-1.5)/4;
    b.box(x,-0.058,d*1.13,span/4-0.04,0.48,0.12,0x4a535c);
    b.box(x,-0.04,d*1.2,0.38,0.16,0.04,rubber);
  }
  if (loco) {
    b.box(0,roof+0.025,0,8.35,0.13,1.76,0x515c66);
    for (const d of sides) collector(b,d*(s.bogie+0.35),-d,d===-1,roof,far);
    if (!far) {
      for (let i=-3;i<=3;i++) {
        b.box(i,roof+0.17,-0.51,0.15,0.32,0.15,0x894435);
        b.box(i,roof+0.15,0.42,0.54,0.19,0.63,steel);
      }
      b.box(0,roof+0.32,-0.51,7.88,0.04,0.04,0xb86546);
    }
  } else if (s.family==='pendolino' && ['081','082'].includes(s.type)) {
    collector(b,6,-1,s.type==='082',roof,far);
    collector(b,-6,1,false,roof,far);
  }
}

export function buffers(b,x,f,far,plough) {
  b.box(x-f*0.62,0.39,0,0.3,0.49,2.59,charcoal);
  for (const d of sides) {
    b.box(x-f*0.29,0.43,d*0.88,0.49,0.25,0.25,rubber);
    b.box(x-f*0.065,0.43,d*0.88,0.125,0.4,0.63,0x42494e);
    if (plough) b.box(x-f*0.64,-0.11,d*0.56,0.2,0.33,1.04,plough);
    if (!far) {
      b.rod([x-f*0.42,0.32,d*0.39],[x-f*0.21,-0.08,d*0.31],0.07,0x9e3b2b);
      b.rod([x-f*0.21,-0.08,d*0.31],[x-f*0.5,-0.1,d*0.2],0.08,rubber);
      b.box(x-f*0.39,0.38,d*0.39,0.12,0.08,0.17,0xe5b63f);
    }
  }
  b.box(x-f*0.26,0.38,0,0.49,0.29,0.37,rubber);
}
