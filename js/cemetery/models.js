import { Stone } from './stone.js';

const brass=0xb99a5c, bronze=0x5c5140, iron=0x342f28;
const granite=[0x44434a,0x714e47,0x2a3033], stone=[0xa6a198,0xc0ad8e,0x797970];
const blooms=[0xc03534,0xffe6c6,0xe29dab,0xe1b039,0xa0588e];

function lantern(b,x,y,z,near,red) {
  const tint=red ? 0x9c2021 : 0xe7b56e;
  if (!near) return b.box(x,y,z,.114,.21,.114,tint,4);
  b.drum(x,y,z,.077,.068,.035,bronze,2);
  b.drum(x,y+.035,z,.051,.067,.028,tint,4,12);
  b.drum(x,y+.063,z,.067,.062,.117,tint,4,12);
  b.drum(x,y+.18,z,.074,.071,.016,brass,2,12);
  b.drum(x,y+.196,z,.071,.037,.036,bronze,2);
  b.drum(x,y+.232,z,.017,.007,.022,brass,2);
  for(const a of [-1,1]) for(const q of [-1,1])
    b.box(x+.047*a,y+.027,z+.047*q,.008,.163,.008,bronze,2);
}

function bouquet(b,x,y,z,v,wreath) {
  if(!wreath) {
    b.drum(x,y,z,.057,.086,.17,0x43443e,1);
    b.drum(x,y+.16,z,.09,.086,.019,brass,2);
    y+=.17;
  }
  const n=wreath ? 14 : 8;
  for(let i=0;i<n;i++) {
    const a=i*6.283/n+v,r=wreath ? .194 : i%2 ? .106 : .052;
    const px=x+r*Math.sin(a),pz=z+r*Math.cos(a);
    const py=y+.074+(wreath ? .014*(i%2) : .031*(i%3));
    const at=(u,h,t)=>[px+u*Math.cos(a)+t*Math.sin(a),h,pz-u*Math.sin(a)+t*Math.cos(a)];
    // Folded leaves spring from the vase or lie along the wreath.
    const stem=at(0,y,wreath ? -.053 : -r);
    for (const s of [-1,1]) {
      const tip=at(.066*s,py-.033,.062),mid=at(.012*s,py,.008);
      const leaf=[stem,at(.051*s,py-.037,-.009),tip,mid];
      b.face(leaf,0x394d21,3);
      b.face(leaf.reverse(),0x243923,3);
    }
    if(wreath && i%3===0) continue;
    const col=blooms[(v*2+i%2)%blooms.length];
    const centre=[px,py+.019,pz];
    for(let j=0;j<5;j++) {
      const t=a+j*Math.PI*.4;
      const petal=d=>[px+.052*Math.cos(t+d),py+.026+.018*Math.sin(t),pz+.052*Math.sin(t+d)];
      const l=petal(-.53),h=petal(.53);
      b.face([centre,h,l],col,3);
      b.face([[px,py-.021,pz],l,h],col,3);
    }
    b.face([at(-.016,py+.022,-.012),at(0,py+.029,.023),at(.016,py+.022,-.012)],0xefaf48,3);
  }
  if(wreath) {
    b.box(x-.034,y+.108,z+.241,.052,.008,.235,0x77261d,3);
    b.box(x+.038,y+.109,z+.232,.057,.008,.188,0xc9985b,3);
  }
}

function cross(b,z,near) {
  b.box(0,.22,z,.44,.17,.34,0x817765);
  b.box(0,.39,z,.31,.24,.25,0xa29580);
  b.box(0,.63,z,.098,1.14,.095,iron,2);
  b.box(0,1.36,z,.69,.096,.095,iron,2);
  if (!near) return;
  for(const x of [-.346,.346]) b.box(x,1.32,z,.049,.18,.12,bronze,2);
  b.box(0,1.72,z,.175,.057,.12,bronze,2);
  b.box(0,.86,z+.056,.284,.197,.028,bronze,2);
  b.box(0,.871,z+.073,.259,.175,.011,0x292925,2);
  b.box(0,1.156,z+.051,.018,.5,.009,brass,2);
  b.box(0,1.4,z+.051,.537,.018,.009,brass,2);
}

// A relief of a willow branch with paired leaves, no personal inscriptions.
function sprig(b,x,y,z) {
  b.box(x,y,z,.009,.151,.009,brass,2);
  for(let i=0;i<6;i++) {
    const s=i%2 ? -1 : 1, h=y+i*.024;
    const leaf=[[x,h],[x+.038*s,h+.019],[x+.054*s,h+.055],[x+.019*s,h+.039]];
    b.slab(s>0 ? leaf : leaf.reverse(),z,.008,brass,2);
  }
}

function relief(b,front,a,h,v,old,urn) {
  const y=urn ? .46 : h*.61;
  const oval=(r,z,colour)=>b.face(Array.from({length:20},(_,i)=>{
    const t=i*Math.PI/10;
    return [Math.cos(t)*r*.77,y+r*Math.sin(t),front+z];
  }),colour,2);
  if(old || v===1) {
    const r=urn ? .103 : .146;
    oval(r,.004,old ? bronze : brass);
    oval(r-.011,.006,0x2d3536);
    sprig(b,0,y-.089,front+.012);
    return;
  }
  if(v===2) {
    const w=a*.66, col=0xb9a376;
    for(const s of [-1,1]) {
      const points=[[s*.011,y],[s*w*.49,y+.01],[s*w,y+.094],[s*w*.61,y+.061],[s*.011,y+.025]];
      b.face(s>0 ? points.map(([x,h])=>[x,h,front+.004]) :
        points.reverse().map(([x,h])=>[x,h,front+.004]),col,2);
    }
    b.box(0,y-.058,front+.004,w*.65,.006,.003,brass,2);
    return;
  }
  b.box(0,y-.089,front+.006,a*1.54,.199,.014,0x262727,1);
  for(const s of [-1,1]) b.box(0,y+.01+s*.087,front+.015,a*1.38,.006,.004,brass,2);
  if(!urn) sprig(b,0,h*.74,front+.01);
  for(const x of [-.048,0,.048]) {
    b.face([[x-.018,y,front+.016],[x,y-.025,front+.016],[x+.018,y,front+.016],[x,y+.025,front+.016]],brass,2);
  }
}

export function monument(form,v,lod) {
  const b=new Stone(), near=lod===0, far=lod===2;
  if(form===9) {
    for(const side of [-1,1]) {
      const x=1.77*side;
      b.box(x,-.45,0,.412,2.58,.412,0xa39a89);
      b.box(x,2.13,0,.517,.11,.517,0x645e55);
      if(far) continue;
      b.drum(x,2.24,0,.153,.052,.245,0xb6aea1);
      for(const y of [.23,1.42]) b.box(x-side*.23,y,.82,.055,.06,1.63,iron,2);
      for(let j=0;j<=10;j++) {
        const h=1.86-.26*Math.sin(j*.23);
        b.box(x-side*.23,.11,j*.16,.033,h,.033,iron,2);
        if(near) b.drum(x-side*.23,h+.11,j*.16,.052,.003,.107,brass,2,4);
      }
    }
    return b.geometry(0,0,0);
  }
  const old=form===2 || form===6, urn=form===5, twin=form===4;
  const w=twin ? 1.36 : form===6 ? .74 : urn ? .79 : 1.02;
  const d=urn ? 1.07 : form===6 ? 1.5 : 2.08;
  const dark=old || form===7 ? stone[v] : granite[v];
  const rim=old ? stone[(v+2)%3] : v===1 ? 0x92867d : 0x77787a;
  const z=-d/2+.189, cx=-w*.31,cz=z+.33;
  const h=urn ? .69 : form===7 ? .95 : twin ? 1.18 : old ? 1.14 : 1.06;
  const top=urn ? .19 : .224;
  // Foundations are sunk deep enough for the steepest accepted corner.
  if(form!==6) {
    b.box(0,-.65,0,w,.76,d,far ? rim : 0x565654);
    if (!far) {
      const cap=form===0 || twin || urn, bed=cap ? dark : v===0 ? 0x504337 : 0x99917d;
      b.box(0,.106,0,w-.11,(cap ? top-.115 : .047),d-.11,bed,cap ? 1 : 6);
      if(near) {
        for(const s of [-1,1]) {
          b.box(s*(w-.094)/2,.101,0,.094,top-.10,d-.188,rim,1);
          b.box(0,.101,s*(d-.094)/2,w,top-.10,.094,rim,1);
        }
      } else b.box(0,.096,0,w,.08,d,rim);
    }
  }
  if (form===3) cross(b,z,near);
  else if (form===8) {
    b.box(0,.1,z,.59,.22,.37,rim);
    b.box(0,.32,z,.469,.32,.322,dark,1);
    if (near) b.box(0,.63,z,.51,.055,.361,rim,1);
    b.drum(0,.65,z,.261,.137,1.09,dark,1,4,Math.PI/4);
    b.drum(0,1.74,z,.139,.002,.22,rim,1,4,Math.PI/4);
  } else {
    const a=(w-(old ? .174 : .116))/2, t=old ? .172 : .142;
    const base=form===6 ? -.65 : far ? .1 : .223;
    if(!far && form!==6) b.box(0,top-.024,z,w-.058,.114,.324,dark,old ? 0 : 1);
    if(far) b.box(0,base,z,2*a,h-base,t,dark);
    else {
      const path=[[-a,base],[a,base]];
      if (old || form===7 || v===1) {
        const rise=old ? a*.87 : a*.31;
        for(let i=0;i<=8;i++) path.push([a*Math.cos(i*Math.PI/8),h-rise+rise*Math.sin(i*Math.PI/8)]);
      } else if (v===2) path.push([a,h-.21],[a*.62,h-.061],[-a*.79,h],[-a,h-.05]);
      else path.push([a,h-.065],[a-.063,h],[-a+.063,h],[-a,h-.065]);
      b.slab(path,z,t,dark,old ? 0 : 1);
      const front=z+t*.5;
      if(near) {
        if(form===6 || form===7) {
          b.box(0,h*.54,front+.004,a*1.41,.26,.012,0x6d675a);
        } else relief(b,front,a,h,v,old,urn);
      }
    }
  }
  if (!far && form!==6 && form!==7) {
    const floor=top-.009;
    if(form!==0 && !twin && !urn) b.box(0,.142,cz,w-.15,floor-.141,.22,rim,1);
    if(v===2) lantern(b,cx,floor,cz,near,form%2===0);
    if (near) {
      if(v!==0 || !old) bouquet(b,w*.29,floor,cz,v,false);
      if(!urn && (v===0 || twin || form===2 || form===3)) bouquet(b,0,form===0 || twin ? floor : .159,.234,v,true);
      if(twin) b.box(0,.218,.153,.017,.011,1.52,bronze,2);
    }
  }
  return b.geometry(cx,top+.113,cz);
}
