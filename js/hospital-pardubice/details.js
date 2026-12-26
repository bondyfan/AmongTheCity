import { K, hash2 } from '../landmarkskit.js';

// Single-stroke capitals in a 6 x 8 grid. Sign faces stay in the landmark
// batch, even in the mesh worker. No remote fonts, bitmaps or extra passes.
const alphabet = {
  A:'00 38 60/14 54', B:'00 08 48 67 65 44 04/44 63 61 40 00',
  C:'67 58 18 07 01 10 50 61', D:'00 08 48 66 62 40 00',
  E:'60 00 08 68/04 54', F:'00 08 68/04 54', G:'67 58 18 07 01 10 50 61 64 34',
  H:'00 08/04 64/60 68', I:'00 08', J:'68 61 50 10 01', K:'00 08/68 02/34 60',
  L:'08 00 60', M:'00 08 34 68 60', N:'00 08 60 68', O:'10 01 07 18 58 67 61 50 10',
  P:'00 08 58 67 65 54 04', R:'00 08 58 67 65 54 04/34 60', S:'67 58 18 07 05 14 54 63 61 50 10 01',
  T:'08 68/38 30', U:'08 01 10 50 61 68', V:'08 30 68', Y:'08 34 68/34 30', Z:'08 68 00 60',
  1:'06 38 30', 2:'07 18 58 67 65 00 60', 3:'07 18 58 67 65 54 34/54 63 61 50 10 01',
  4:'50 58 03 63', 5:'68 08 04 54 63 61 50 10 01', 0:'10 01 07 18 58 67 61 50 10',
  '→':'04 84/47 84 41', '←':'84 04/47 04 41', '↑':'08 38 68/05 38 65/38 30',
};
const width = c => c==='I' ? 0 : c==='1'||c===' ' ? 3 : c==='→'||c==='←' ? 8 : 6;

export function label(F, text, u, v, y, h, color=0xffffff, weight=1.22) {
  const k=F.k, [nx,nz]=F.dir(0,1);
  k.set(color);
  k.gl=.14;
  const chars=Array.from(text.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
  const step=h/8, half=weight*step/2;
  let left=u-(chars.reduce((n,c)=>n+width(c)+2.95,0)-2.95)*step/2;
  for (let i=0;i<chars.length;i++) {
    const ch=chars[i];
    // Use intersecting stroke edges instead of overlapping square caps.
    // The latter leave spikes at corners when seen from the walking camera.
    function trace(pts) {
      const edges=pts.slice(1).map(([x,y],j)=>{
        const dx=x-pts[j][0], dy=y-pts[j][1], len=Math.hypot(dx,dy);
        return [dy/len,-dx/len];
      });
      const closed=pts[0][0]===pts.at(-1)[0] && pts[0][1]===pts.at(-1)[1];
      const strip=pts.map(([x,z],j)=>{
        const a=edges[j-1] ?? (closed?edges.at(-1):edges[0]);
        const b=edges[j] ?? (closed?edges[0]:edges.at(-1));
        const scale=half/Math.max(.36,1+a[0]*b[0]+a[1]*b[1]);
        const du=(a[0]+b[0])*scale, dy=(a[1]+b[1])*scale;
        return [F.P(left+x*step-du,v,y+z*step-dy),F.P(left+x*step+du,v,y+z*step+dy)];
      });
      for(let j=1;j<strip.length;j++)
        k.quad(strip[j-1][0],strip[j-1][1],strip[j][1],strip[j][0],nx,0,nz);
    }
    if (ch!==' ') for (const path of alphabet[ch].split('/'))
      trace(path.split(' ').map(p=>[+p[0],+p[1]]));
    const centre=width(ch)/2;
    if ('ÁÉÍÝ'.includes(text[i])) trace([[centre-.6,9.5],[centre+1.3,11.3]]);
    if (text[i]==='Ř') trace([[1,11.4],[3,9.7],[5,11.4]]);
    left+=(width(ch)+2.95)*step;
  }
  k.gl=0;
}

export const white=0xe6e5df, steel=0x323d46, yellow=0xffb000, blue=0x113d67;
export function pane(F,a,b,v,y0,y1,cols=2,rows=1,tone=0x587184,lit=.08) {
  const k=F.k, [x,z]=F.dir(0,1);
  k.set(tone,K.glassDark); k.gl=lit;
  k.pane(F.P(a,v,y0),F.P(b,v,y0),F.P(b,v,y1),F.P(a,v,y1),x,z,cols,rows);
  k.gl=0;
}

// Narrow double-height bronze mullions, then the recessed ward windows and
// their projecting white maintenance grid. The central atrium stays glazed.
export function wing(F, width, count, seed, depth=.8) {
  const k=F.k, step=width/count;
  for (let i=0;i<count;i++) {
    const x=i*step;
    for (let j=0;j<2;j++)
      pane(F,x,x+step,.035,j*4.55+.24,j*4.55+4.49,3,2,0x405261,.12);
    for(let j=0;j<5;j++) {
      const r=hash2(i,j,seed), y=9.18+j*4.36;
      pane(F,x,x+step,.04,y,y+4.34,3,1,r<.2?0x495969:r<.68?0x526576:0x647584,r<.48?.06:.32);
      k.set(steel);
      F.face('f',x,x+step,0,.07,y+3.1,y+3.18);
      if (r<.28) {
        k.set(0x899096,K.slats);
        F.face('f',x+.08,x+step-.08,0,.09,y+2+r*3,y+3.95);
      }
    }
  }
  k.set(0xf7f7f4,K.panel);
  for(let i=0;i<=count;i++) {
    const x=i*step;
    F.box(Math.max(0,x-.49),Math.min(width,x+.49),.08,depth,9,31.43,{b:false},true,i>0);
  }
  for(let i=0;i<=5;i++) {
    const y=9+i*4.36;
    F.box(0,width,.06,depth+.025,y,y+(i===5?.63:.94),{b:false},true,true);
  }
}
