// All fittings use the building's existing roof geometry and local axes.
// Checking just four corners misses a narrow slot and even a whole light well.
import { pointInPolygon } from './geo.js';
import { styleSeed } from './czech-districts.js';
import { PIN_U, PIN_V, roofPin, rnd } from './typologycells.js';

// Rectangle vs boundary segment: separate on the two box axes and on
// the segment normal. With no crossings, one interior point is sufficient.
export function clearRoof(f, x, z, ux, uz, w, d) {
  function crosses(ring) {
    const a=ring[ring.length-1];
    let u=(a[0]-x)*ux+(a[1]-z)*uz, v=(a[0]-x)*uz-(a[1]-z)*ux;
    for (const b of ring) {
      const p=(b[0]-x)*ux+(b[1]-z)*uz, q=(b[0]-x)*uz-(b[1]-z)*ux;
      if (Math.min(u,p)<=w && Math.max(u,p)>=-w && Math.min(v,q)<=d && Math.max(v,q)>=-d &&
          Math.abs(u*q-v*p)<=w*Math.abs(q-v)+d*Math.abs(p-u)) return true;
      u=p; v=q;
    }
    return false;
  }
  if (!pointInPolygon(x,z,f.o) || crosses(f.o)) return false;
  if (f.i) for (const h of f.i)
    if (h.length>=3 && (pointInPolygon(x,z,h) || crosses(h))) return false;
  return true;
}

// Plan in rows parallel to the street block, with a second position on
// the opposite wing if the first one would occupy a courtyard. Bounded
// attempts, independent of roof subdivision and rendering distance.
export function deckPlan(f, typ, roof, S, levels) {
  const out=[];
  if (S.area<76 || S.short<5 || roof.style==='glass' || roof.style==='grass') return out;
  const id=styleSeed(f), along=S.L>=S.W, L=S.long, W=S.short;
  const hand=rnd(id,730)<.5 ? -1 : 1;
  const works=typ==='hall' || typ==='retail' || typ==='brick' || typ==='pavilion';
  const flats=typ==='panel' || typ==='block' || typ==='functional' || typ==='nova';
  const machine=works || typ==='office' || typ==='civic';
  const add=(unit,a,b,width,depth,h,hex)=>{
    const u=along?a:b, v=along?b:a, w=along?width:depth, d=along?depth:width;
    if (Math.abs(u)+w/2+.64>=S.L/2 || Math.abs(v)+d/2+.64>=S.W/2) return false;
    for (const p of out) if (Math.abs(p.u-u)<(p.w+w)/2+.66 && Math.abs(p.v-v)<(p.d+d)/2+.66) return false;
    const x=(S.cu+u)*S.ux+(S.cv+v)*S.vx, z=(S.cu+u)*S.uz+(S.cv+v)*S.vz;
    if (!clearRoof(f,x,z,S.ux,S.uz,w/2+.64,d/2+.64)) return false;
    out.push({k:'box',unit,u,v,w,d,h,hex});
    return true;
  };
  if (!works && (flats || machine) && levels>=4) {
    const n=typ==='panel' ? Math.min(4,Math.max(1,Math.round(L/19))) : 1;
    const height=2.1+rnd(id,731)*.52;
    const tone=[0xbab9b2,0xa6a7a5,0xcac5b9,0x939b9e][id%4];
    for (let i=0; i<n; i++) {
      const a=L*((i+.5)/n-.5), b=hand*Math.min(W*.135,3);
      if (!add('lift',a,b,4.6,3.55,height,tone))
        add('lift',a-L*.18,-hand*W*.29,3.8,3.1,height,tone);
    }
  }
  if (machine && S.area>=125) {
    const count=Math.min(3,1+Math.floor(S.area/610));
    const axis=hand*W*(works ? .27 : .22);
    for (let i=0; i<count; i++) {
      const a=L*((i+.5)/count-.5)*.8;
      if (!add('cooler',a,-axis,4.25,2.1,1.34,0xb7bdbe))
        add('cooler',a,axis,3.75,1.9,1.28,0x9ca4a7);
    }
  }
  if ((works && W>=11) || (typ==='office' && W>=16 && rnd(id,732)<.55)) {
    // Patent glazing over the production floor, parallel roof lanterns
    // with an opaque upstand, a ridge and transverse glazing bars.
    const n=Math.min(3,Math.max(1,Math.floor(L/13)));
    for (let i=0; i<n; i++)
      add('lantern',L*((i+.5)/n-.5),hand*W*.155,Math.min(14,L/n*.74),2.65,1.18,0x696e70);
  } else if (flats || typ==='house' || typ==='tenement') {
    const count=typ==='house' ? 1 : Math.min(4,Math.ceil(L/12));
    for (let i=0; i<count; i++) {
      const a=L*((i+.5)/count-.5)*.9;
      if (!add('vent',a,-hand*W*.23,1.34,.73,1.04,0x8c9395))
        add('vent',a+2.6,hand*W*.18,1.34,.73,1.04,0x90938e);
    }
  }
  // Only link two aligned coolers if the whole service duct clears the
  // courtyard, other fittings and parapets. Keep it on the first unit so
  // no new independent object has to follow damage or LOD swaps.
  if (machine) for (let i=1; i<out.length; i++) {
    const p=out[i-1], q=out[i];
    if (p.unit!=='cooler' || q.unit!=='cooler' || (along ? p.v!==q.v : p.u!==q.u)) continue;
    const u=(p.u+q.u)/2, v=(p.v+q.v)/2;
    const gap=along ? q.u-p.u-p.w : q.v-p.v-p.d;
    if (gap<1 || gap>15) continue;
    const a=along ? gap/2 : .43, b=along ? .43 : gap/2;
    if (out.some(o=>o!==p && o!==q && Math.abs(o.u-u)<o.w/2+a+.3 && Math.abs(o.v-v)<o.d/2+b+.3)) continue;
    if (clearRoof(f,(S.cu+u)*S.ux+(S.cv+v)*S.vx,(S.cu+u)*S.uz+(S.cv+v)*S.vz,S.ux,S.uz,a+.3,b+.3))
      p.duct=gap;
  }
  return out;
}

const up=[0,1,0], seam=[.081,.089,.094], glass=[.132,.21,.274], frame=[.44,.47,.46];
function quad(sink,a,b,c,d,normal,rgb) {
  sink.triFacing(...a,...b,...c,...normal,...rgb);
  sink.triFacing(...a,...c,...d,...normal,...rgb);
}

export function deckUnit(sink, box, S, item, x, z, y, near) {
  const {unit,w,d,h,hex}=item;
  const [ux,uz,a,b]=w>=d ? [S.ux,S.uz,w/2,d/2] : [S.vx,S.vz,d/2,w/2];
  const pt=(u,v,t)=>[x+ux*u+uz*v,y+t,z+uz*u-ux*v];
  const course=(pad,lo,hi,col)=>box(sink,x,z,ux,uz,a+pad,b+pad,y+lo,y+hi,col);
  const front=(mid,r,lo,hi,rgb)=>{
    const p=(u,t)=>pt(mid+u,b+.041,t);
    quad(sink,p(-r,lo),p(r,lo),p(r,hi),p(-r,hi),[uz,0,-ux],rgb);
  };
  if (unit==='lantern') {
    course(0,0,.39,hex);
    for (const side of [-1,1]) {
      const strip=(u,v,offset,rgb)=>quad(sink,pt(u,side*b,.39+offset),pt(v,side*b,.39+offset),
        pt(v,0,h+offset),pt(u,0,h+offset),up,rgb);
      sink.pinTo?.(...roofPin('glass'));
      strip(-a,a,0,glass);
      sink.pinTo?.(PIN_U,PIN_V);
      sink.triFacing(...pt(side*a,-b,.39),...pt(side*a,b,.39),...pt(side*a,0,h),
        side*ux,0,side*uz,...seam);
      if (near) for (let i=-2; i<=2; i++) strip(a*i/3-.055,a*i/3+.055,.038,frame);
    }
    return;
  }
  if (unit==='vent') {
    box(sink,x,z,ux,uz,a,b,y,y+h,hex,seam);
    if (near) front(0,a-.12,h-.31,h-.095,seam);
    return;
  }
  if (unit==='lift') {
    course(0,0,h-.19,hex);
    course(.09,h-.19,h,0x687075);
    front(-a*.4,.47,.1,h-.31,[.23,.246,.25]);
    front(a*.43,.49,.79,1.54,seam);
    if (near) {
      for (let i=0; i<4; i++) {
        const height=.88+i*.15;
        const p=(u,t)=>pt(a*.43+u,b+.076,height+t);
        quad(sink,p(-.49,0),p(.49,0),p(.49,.049),p(-.49,.049),[uz,0,-ux],frame);
      }
    }
    return;
  }
  // Two recessed fan wells read as circles from a helicopter. Keep the
  // housings and dark grilles at medium distance, add hubs only up close.
  box(sink,x,z,ux,uz,a,b,y,y+h,hex,[.185,.202,.209]);
  front(0,a-.14,.22,h-.34,seam);
  if (item.duct) {
    const end=a+item.duct;
    const hat=(left,right,t,rgb)=>quad(sink,pt(left,-.43,t),pt(right,-.43,t),
      pt(right,.43,t),pt(left,.43,t),up,rgb);
    hat(a,end,.68,[.47,.5,.5]);
    for (const s of [-1,1]) {
      const v=.43*s;
      quad(sink,pt(a,v,0),pt(end,v,0),pt(end,v,.68),pt(a,v,.68),[s*uz,0,-s*ux],[.31,.34,.36]);
    }
    if (near) for (let i=1; i<4; i++) {
      const k=a+item.duct*i/4;
      hat(k-.052,k+.052,.716,seam);
    }
  }
  for (const mid of [-a*.5,a*.5]) {
    const at=i=>pt(mid+.77*b*Math.cos(i*Math.PI/4),.77*b*Math.sin(i*Math.PI/4),h+.037);
    const c=at(0);
    for (let i=2; i<8; i++) sink.triFacing(...c,...at(i-1),...at(i),...up,.029,.039,.043);
    if (near) {
      for (const sign of [-1,1]) {
        const p=(u,v)=>pt(mid+u,v*sign,h+.075);
        quad(sink,p(-.11,0),p(.11,0),p(.21,.64*b),p(-.12,.64*b),up,[.146,.155,.16]);
      }
      const hub=(u,v)=>pt(mid+u*.14,v*.14,h+.105);
      quad(sink,hub(-1,-1),hub(1,-1),hub(1,1),hub(-1,1),up,frame);
    }
  }
}
