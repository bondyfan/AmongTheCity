// Condensed channel letters on the open rooftop rack. Coordinates in
// tenths of the cap height. Use the same outlines flat on the east cores.
import { ShapeUtils, Vector2 } from 'three';
import { K } from '../landmarkskit.js';
import { box, strip } from './detail.js';

const outlines = {
  E: [10, '0,0 10,0 10,2 6,2 6,4 10,4 10,6 6,6 6,8 10,8 10,10 0,10', '2,2 2,4 4,4 4,2','2,6 2,8 4,8 4,6'],
  e: [5, '0,1 1,0 4,0 5,1 5,3 3,3 3,1.7 2,1.7 2,3.7 5,3.7 5,7 4,8 1,8 0,7', '2,5 2,6.4 3,6.4 3,5'],
  n: [5, '0,0 2,0 2,6 3,6 3,0 5,0 5,7 4,8 3,8 2,7.3 2,8 0,8'],
  t: [3.6,'0,6 0.7,6 0.7,1 1.7,0 3.6,0 3.6,1.8 2.7,1.8 2.7,6 3.6,6 3.6,8 2.7,8 2.7,10 .7,10 .7,8 0,8'],
  r: [4.5,'0,0 2,0 2,6.2 2.8,6.2 2.8,4.6 4.5,4.6 4.5,7 3.5,8 2.8,8 2,7.3 2,8 0,8'],
  i: [2,'0,0 2,0 2,8 0,8'],
  a: [5,'0,1 1,0 2.3,0 3,.6 3,0 5,0 5,7 4,8 1,8 0,7 0,5.5 2,5.5 2,6.4 3,6.4 3,5.2 0,3.7','2,1.7 2,3.1 3,3.7 3,1.7'],
};
function shape(...paths) {
  const rings=paths.map(path=>path.split(' ').map(p=>new Vector2(...p.split(',').map(Number))));
  const faces=ShapeUtils.triangulateShape(rings[0],rings.slice(1));
  return {rings,faces};
}
const glyphs={};
for(const [ch,[width,...paths]] of Object.entries(outlines)) glyphs[ch]={width,...shape(...paths)};
const dot=shape('0,8.6 2,8.6 2,10 0,10');

function letter(F,{rings,faces},x,y,v,s,depth,width) {
  const k=F.k, p=(a,d)=>F.P(x+a.x*s*width,v+d,y+a.y*s);
  const pts=rings.flat().map(a=>p(a,0));
  for (const [a,b,c] of faces) k.tri(pts[a],pts[b],pts[c],F.nx,0,F.nz);
  if (!depth) return;
  for (const ring of rings) {
    for(let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      const [nx,nz]=F.dir(b.y-a.y,0);
      k.quad(p(a,0),p(b,0),p(b,-depth),p(a,-depth),nx,a.x-b.x,nz);
    }
  }
  const back=rings.flat().map(a=>p(a,-depth));
  for (const [a,b,c] of faces) k.tri(back[a],back[b],back[c],-F.nx,0,-F.nz);
}

export function name(F,text,centre,v,y,h,depth=0) {
  const s=h/10, width=c=>c==='E'?1:.86;
  const advance=c=>c===' '?3:glyphs[c].width*width(c)+.82;
  let x=centre-([...text].reduce((w,c)=>w+advance(c),0)-.82)*s/2;
  for (const c of text) {
    if(c!==' ') {
      // Only the channel letters over the entrance light up at night.
      F.k.set(c==='E'?0xfa5329:0x202126,K.plaster).gl=h>2 ? (c==='E'?.44:.96) : 0;
      letter(F,glyphs[c],x,y,v,s,depth,width(c));
      if(c==='i') letter(F,dot,x,y,v,s,depth,width(c));
    }
    x+=s*advance(c);
  }
}

export function rack(F,far) {
  for(const y of [16.28,17.76]) box(F,-11.4,11.1,46.84,46.95,y,y+.08,0x44484b,K.metal);
  if(!far) for(let x=-11.2;x<=11;x+=3.16) {
    box(F,x-.042,x+.042,46.74,46.84,15.78,17.85,0x424749,K.metal);
    for (const d of [-1,1]) {
      const side=F.sub(x,46.73,0,d*Math.PI/2);
      strip(side,0,17.76,d*1.52,15.95,.04,.084,0x67696b);
    }
  }
  name(F,'E enteria arena',-.65,47.15,16.28,2.55,far?0:.19);
}
