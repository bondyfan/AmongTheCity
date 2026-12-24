import { sides, rubber, steel, charcoal } from './geometry.js';
import { buffers } from './gear.js';

const blue = 0x126ed2, navy = 0x1e396f, white = 0xf1f4f3, zinc = 0xc3cdd2;
const sun = 0xffd21a, aqua = 0x00a8cb, yellow = 0xffc510, mask = 0x222e3b;
const serial = { '681':'681 003-0','682':'682 003-9','362':'362 159-6','384':'384 001-5',
  '1216':'1216 233','193':'193 205-2','Afmpz':'80-90 019-1','Afmpz 890':'80-91 004-2' };

// Each station is height, setback from coupling plane, half-width of
// the flat face and paint up to the following station. The quarter-rounds
// between the face and the sides shrink towards the roof.
function profile(s) {
  switch (s.family) {
    case 'pendolino': return [
      [-0.24,0.58,0.78,aqua],[0.12,0.47,0.91,aqua],[0.26,0.16,0.98,aqua],
      [0.54,0.07,0.99,zinc],[0.96,0.12,1,zinc],[1.3,0.31,1.01,sun],
      [1.73,0.79,1,mask],[1.9,1.06,1,mask],[2.92,2.94,0.88,mask],
      [3.04,3.38,0.77,mask],[3.14,4.35,0.67,mask],
    ];
    case 'rychlik': return [
      [0.15,0.69,1.36,charcoal],[0.7,0.6,1.36,zinc],[1.57,0.49,1.37,blue],
      [2.08,0.56,1.37,blue],[3.1,0.73,1.36,blue],[3.22,0.76,1.28,zinc],
      [3.47,0.94,1.06,0x59636b],[3.53,1.12,0.99,steel],
    ];
    case 'railjet': return [
      [0.08,0.76,1.13,charcoal],[0.66,0.6,1.14,navy],[1.68,0.52,1.09,navy],
      [1.88,0.55,1.08,navy],[3.03,1.1,0.93,navy],[3.24,1.32,0.85,navy],
      [3.45,1.76,0.75,navy],[3.53,2.23,0.69,navy],
    ];
    default: {
      const rj = s.family==='regiojet', base = rj ? yellow : s.passenger ? blue : white;
      return [[0.08,0.78,1.15,charcoal],[0.69,0.6,1.18,base],[1.48,0.55,1.18,rj?yellow:s.passenger?white:blue],
        [1.95,0.6,1.15,rj?zinc:navy],[3.19,1.13,1.09,rj?zinc:navy],
        [3.39,1.39,1.01,rj?steel:navy],[3.53,1.78,0.9,navy]];
    }
  }
}

export function cabLength(s) {
  return s.family==='pendolino' ? 6.4 : s.passenger ? 3.7 : s.family==='rychlik' ? 2.45 : 3.14;
}
export function cab(k,s,d) {
  const {b,far,labels,lamps,high} = k;
  const X = distance => d*(s.front-distance);
  const pend = s.family==='pendolino', eso = s.family==='rychlik', rail = s.family==='railjet';
  const reg = s.family==='regiojet', vectron = !pend && !eso && !rail;
  const length = cabLength(s), half = s.width/2, profileRows = profile(s);
  function offset(y) {
    let a = profileRows[0];
    for (const row of profileRows.slice(1)) {
      if (row[0]>=y) return a[1]+(y-a[0])/(row[0]-a[0])*(row[1]-a[1]);
      a = row;
    }
    return a[1];
  }
  const pt = (y,z,bump=0.01) => [X(offset(y)-bump),y,z];
  const corner = (row,t) => {
    const [y,dist,w] = row;
    const r = Math.min(half, w+(pend ? 0.39 : 0.47), half-Math.max(0,y-(pend?2.65:2.82))**2*0.68);
    const depth = Math.min(length-dist,pend?1.57:eso?0.12:rail?1:0.73);
    const count = far ? 2 : 9, points = [[X(dist),y,t*w]];
    for (let j=1;j<=count;j++) {
      const a = 0.5*Math.PI*j/count;
      points.push([X(dist+depth*(1-Math.cos(a))),y,t*(w+(r-w)*Math.sin(a))]);
    }
    points.push([X(length),y,t*r]);
    return points;
  };
  const lo = pend ? 1.94 : eso ? 2.1 : rail ? 1.92 : 1.98;
  const hi = pend ? 2.91 : eso ? 3.08 : rail ? 3.02 : 3.15;
  const ww = pend ? 0.94 : eso ? 1.25 : rail ? 1 : 1.07;
  const pane = (t,y,Y,l,r,L,R,col,h,batch=b) =>
    batch.face(col,pt(y,l*t,h),pt(y,r*t,h),pt(Y,R*t,h),pt(Y,L*t,h));
  for (let i=1;i<profileRows.length;i++) {
    const a=profileRows[i-1], c=profileRows[i], paint=a[3];
    if (a[0]<=lo && c[0]>=hi) {
      // The windscreen is a hole in the raked sheet, with a solid surround.
      const bottom=a[2]+(c[2]-a[2])*(lo-a[0])/(c[0]-a[0]);
      const top=a[2]+(c[2]-a[2])*(hi-a[0])/(c[0]-a[0]);
      pane(1,a[0],lo,-a[2],a[2],-bottom,bottom,paint,0);
      pane(1,hi,c[0],-top,top,-c[2],c[2],paint,0);
      for (const t of sides) pane(t,lo,hi,ww,bottom,ww-0.08,top,paint,0);
    } else {
      b.face(paint,pt(a[0],-a[2],0),pt(a[0],a[2],0),pt(c[0],c[2],0),pt(c[0],-c[2],0));
    }
    for (const t of sides) {
      const A=corner(a,t), B=corner(c,t);
      b.strip(paint,A.slice(0,-1),B.slice(0,-1));
      let side = paint;
      if (vectron && a[0]>=0.69 && a[0]<1.95) side = reg?yellow:s.passenger?blue:white;
      if (pend && a[0]===1.3) side = zinc;
      b.strip(side,A.slice(-2),B.slice(-2));
    }
  }
  const cap=profileRows.at(-1), roof=cap[0], w=corner(cap,1).at(-1)[2];
  b.face(cap[3],[X(cap[1]),roof,-cap[2]],[X(cap[1]),roof,cap[2]],[X(length),roof,w],[X(length),roof,-w]);
  b.box(X(length-0.09),1.52,0,0.17,2.86,s.width-0.11,mask);
  if (!pend) buffers(b,X(0),d,far,eso||rail?sun:charcoal);

  if (!far) {
    const driver = pend ? 3.92 : eso ? 1.56 : 1.99;
    const desk = pend ? 1.91 : eso ? 0.93 : 1.14;
    b.box(X(desk+0.14),lo-0.116,0,pend?1.69:0.93,0.27,2.38,charcoal);
    b.box(X(driver),1.63,0,1.22,0.12,2.57,0x404851);
    b.box(X(driver+0.19),2.271,0.42,0.155,0.93,0.527,0x566679,-d*0.095);
    b.box(X(driver+0.24),2.735,0.42,0.205,0.19,0.396,0x262d3b);
    b.box(X(driver-0.097),1.854,0.42,0.561,0.129,0.54,0x394252);
    b.box(X(driver),1.718,0.42,0.117,0.24,0.119,steel);
    for(const t of sides) {
      b.box(X(desk),lo+0.081,t*0.44,0.17,0.185,0.49,0x1b242c,-d*0.36);
      b.box(X(desk+0.12),lo+0.141,t*0.87,0.047,0.279,0.041,steel);
      b.box(X(desk+0.12),lo+0.268,t*0.87,0.071,0.079,0.098,0x2a3036);
    }
    b.box(X(length-0.189),2.322,-0.42,0.031,1.1,0.709,0x677a80);
  }
  const lampH = pend ? 1.515 : eso ? 0.94 : rail ? 1.02 : 0.99;
  for (const t of sides) {
    const inner = pend||rail ? 0.011 : 0.062;
    pane(t,lo,hi,0,inner,0,inner,rubber,0.002);
    pane(t,lo,hi,ww-0.048,ww,ww-0.128,ww-0.08,rubber,0.002);
    pane(t,lo,lo+0.054,inner,ww,inner,ww-0.003,rubber,0.004);
    pane(t,hi-0.062,hi,inner,ww-0.081,inner,ww-0.08,rubber,0.004);
    pane(t,lo+0.048,hi-0.054,inner,ww-0.045,inner,ww-0.122,far?0x435b6c:0x507792,0,far?b:k.glass);
    pane(t,hi-0.19,hi-0.059,inner+0.006,ww-0.124,inner+0.006,ww-0.124,0x344452,-0.061);
    if (!far) {
      b.rod(pt(lo-0.05,t*0.19,0.075),pt(lo+0.45,t*0.53,0.075),0.032,0x15181c);
      b.rod(pt(lo+0.1,t*0.62,0.087),pt(hi-0.15,t*0.36,0.087),0.023,0x15181c);
    }
    const lz = (pend ? 0.749 : eso ? 1.08 : rail ? 0.94 : 1.025)*t;
    if (pend) {
      pane(t,1.355,1.674,0.51,0.9,0.6,0.995,rubber,0.037);
      b.rod(pt(0.315,0.852*t,0.02),pt(1.022,0.914*t,0.051),0.019,0x687987);
      b.rod(pt(1.022,0.914*t,0.051),pt(1.144,0.74*t,0.029),0.019,0x687987);
      b.rod(pt(1.144,0.74*t,0.029),pt(1.144,0,0.029),0.019,0x687987);
      pane(t,1.382,1.652,0.54,0.88,0.62,0.967,0x515e69,0.05);
      pane(t,1.436,1.58,0.66,0.827,0.69,0.851,steel,0.065);
      b.face(sun,[X(1.86),1.3,t*(half+0.005)],[X(length),2.02,t*(half+0.005)],
        [X(length),2.34,t*(half+0.005)],[X(2.36),1.73,t*(half+0.005)]);
    } else {
      const bottom = eso?0.79:0.73, top = eso?1.09:1.461;
      pane(t,bottom,top,Math.abs(lz)-0.165,Math.abs(lz)+0.155,Math.abs(lz)-0.16,Math.abs(lz)+0.12,mask,0.022);
      if (eso) {
        b.disc(X(offset(lampH)-0.046),lampH,t*0.81,0.237,0.237,rubber,'x');
        b.disc(X(offset(lampH)-0.055),lampH,t*0.81,0.148,0.148,0x963c37,'x');
      } else {
        b.disc(X(offset(1.29)-0.048),1.29,lz,0.216,0.217,steel,'x');
        b.disc(X(offset(1.29)-0.052),1.29,lz,0.17,0.17,0x354048,'x');
      }
      b.disc(X(offset(lampH)-0.071),lampH,lz,0.245,0.245,steel,'x');
    }
    const bulb = lamps ?? b;
    if (pend) {
      const beam = i => pt(1.521+0.073*Math.sin(i*Math.PI/6),lz+0.079*Math.cos(i*Math.PI/6),0.08);
      for(let j=0;j<12;j++) bulb.face(white,pt(1.521,lz,0.08),beam(j),beam(j+1));
    }
    else bulb.disc(X(offset(lampH)-0.093),lampH,lz,0.173,0.173,white,'x');
    if (vectron) {
      for (let j=0;j<4;j++) {
        const y=0.83+j*0.195, l=0.156+j*0.042;
        pane(t,y,y+0.054,l,0.86,l+0.012,0.86,rubber,0.024);
      }
    }
    // Swept reveal wrapping the cab into the side of each Jet.
    if (!eso && !pend) {
      const curve = (m,y) => [X(m), y,t*(half+0.004)];
      const line = (m,y,h,M,Y,H,c) => b.face(c,curve(m,y),curve(M,Y),curve(M,H),curve(m,h));
      const stripe = reg ? yellow : s.passenger ? blue : rail ? 0x1366b5 : white;
      const start = rail ? 1.58 : 1.32;
      line(start,0.69,1.47,2.17,0.787,1.94,stripe);
      line(2.17,0.787,1.94,length,1.12,2.49,stripe);
      line(start,1.47,1.95,2.17,1.94,2.66,white);
      line(2.17,1.94,2.66,length,2.49,2.714,white);
      line(start,0.39,0.69,2.17,0.39,0.787,reg?yellow:navy);
      line(2.17,0.39,0.787,length,0.39,1.12,reg?yellow:navy);
      if(!reg) b.face(white,[X(2.49),0.411,t*(half+0.009)],[X(length),0.411,t*(half+0.009)],
        [X(length),1.021,t*(half+0.009)],[X(2.49),0.57,t*(half+0.009)]);
    }
    const a = pend ? 3.9 : eso ? 0.99 : rail ? 2.04 : 1.85;
    const side = (m,y,h=0.013) => [X(m),y,t*(half+h)];
    b.face(rubber,side(a,2.03),side(length-0.25,2.03),side(length-0.24,2.8),side(a+0.39,2.8));
    b.face(0x465b68,side(a+0.09,2.11,0.019),[X(length-0.34),2.11,t*(half+0.019)],
      [X(length-0.34),2.73,t*(half+0.019)],[X(a+0.43),2.73,t*(half+0.019)]);
    if (!far) {
      b.box(X(length-0.33),2.35,t*(half+0.042),0.045,0.52,0.044,steel);
      if(!pend) {
        b.box(X(a+0.057),2.295,t*(half+0.05),0.06,0.443,0.074,rubber);
        b.box(X(a+0.052),2.456,t*(half+0.097),0.093,0.221,0.141,steel);
      }
    }
  }
  if (pend) {
    b.box(X(0.077),0.436,0,0.063,0.197,0.259,rubber);
    b.box(X(0.052),0.451,0,0.045,0.071,0.17,steel);
  }
  if (!pend) {
    const h = eso ? 1.82 : rail ? 3.188 : 3.295;
    b.box(X(offset(h)-0.014),h,0,0.22,0.226,0.4,rubber);
    (high??b).disc(X(offset(h)-0.14),h,0,0.21,0.153,white,'x');
  }
  if (far) return;
  const logo = pend ? 1.5 : eso ? 1.325 : rail ? 1.47 : 1.716;
  const color = eso || (s.passenger && !pend && !rail) ? navy : pend ? aqua : white;
  labels.add(rail?'rail':reg?'regio':'symbol',X(offset(logo)-0.065),logo,0,rail||reg ? 1.04:0.51,0.32,color,d,'x',pend?-d*1.12:0);
  const y = pend ? 1.086 : eso ? 0.933 : rail ? 0.848 : 1.805;
  const z = eso||pend?0:rail?0.51*d:-0.642*d;
  if (eso) b.box(X(offset(y)-0.05),y,z,0.045,0.195,0.78,0xad251d);
  if (!reg) labels.add(serial[s.type],X(offset(y)-0.083),y,z,0.693,0.168,pend?aqua:color===navy && !eso ? navy:white,d,'x',pend?-d*0.56:0);
}
