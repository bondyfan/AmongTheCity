import { FENCE, PIT, BASE } from './plan.js';

const steel=0x594238, rail=0xf27626, yellow=0xf5ab1a, concrete=0xc1bbb1;
const noise=(a,b)=>Math.abs(Math.sin(a*83.12+b*61.51)*1672.23)%1;
const at=(p,h)=>[p[0],h,p[1]];

function rim(k) {
  for(let i=0;i<PIT.length;i++) {
    const j=(i+1)%PIT.length, a=PIT[i],b=PIT[j],u=FENCE[i],v=FENCE[j];
    const l=Math.hypot(b[0]-a[0],b[1]-a[1]);
    k.face(at(a,0),at(b,0),at(v,0),at(u,0),i===7 ? 0xb69b77 : 0x9d876f);
    k.face(at(u,0),at(v,0),at(v,-6),at(u,-6),0x876f56);
    const soil=BASE-.16;
    k.face(at(a,0),at(a,soil),at(b,soil),at(b,0),0x76513a);
    k.face(at(a,soil),at(b,soil),[56,soil,-275],null,0x957151);
    k.at(...a,Math.atan2(b[1]-a[1],b[0]-a[0]));
    k.box(l/2,-.37,0,l,.75,.72,0x928a7c);
    // The eastern end of the ramp meets edge 6 at the haul road.
    const guarded=i===6 ? l*3.5/15 : l;
    // Steel soldier piles with timber infill, walers and tie plates.
    for(let n=0;n<l;n+=2.45) {
      k.box(n,BASE/2,.11,.26,-BASE,.26,steel);
      k.box(n,-1.89,.38,.48,.48,.09,0xb0a599,true);
      if(n<guarded) k.box(n,.58,0,.065,1.22,.065,rail,true);
    }
    for(const y of [-1.89,-5.7]) k.box(l/2,y,.23,l,.27,.25,0x44332f);
    for(const y of [.56,1.13]) k.box(guarded/2,y,0,guarded,.08,.08,rail);
    for(let n=0;n<l;n+=5.2) {
      const w=Math.min(l-n,5.2);
      k.box(n+w/2,.008,-1.89,w-.055,.06,2.77,noise(n,i)<.5 ? 0xb2a28f : 0xaca18e,true);
    }
    // Groundwater risers and blue discharge header.
    k.box(l/2,-.7,.45,l,.15,.15,0x317090,true);
    for(let n=8;n<guarded;n+=34) {
      k.tube(n,BASE,.55,n,.53,.55,.31,0x386892);
      k.box(n,.51,.55,.49,.19,.49,yellow,true);
    }
  }
}

function fencing(k) {
  for(let i=0;i<FENCE.length;i++) {
    // Reverse the edge, so the positive Z face looks out to the street.
    const a=FENCE[(i+1)%FENCE.length],b=FENCE[i];
    const l=Math.hypot(b[0]-a[0],b[1]-a[1]), n=Math.ceil(l/3.5), w=l/n;
    k.at(...a,Math.atan2(b[1]-a[1],b[0]-a[0]));
    k.box(l/2,1.99,0,l,.085,.11,0x879399);
    k.box(l/2,.09,0,l,.32,.14,0x797773);
    for(let j=0;j<n;j++) {
      const x=j*w, gate=(i===7 && (j===27||j===28)) || (i===9 && j>=12 && j<=14);
      const branded=i===7 && [2,3,4,16,17,18,30,31,32].includes(j);
      const open=gate || (i===7 && !branded && (j%7<4 || j>=19&&j<30)) || (i===8 && j<7) || (i===9 && j%6<3);
      k.box(x,1,0,.085,2.08,.085,0x495960);
      k.box(x,.12,0,.39,.25,.76,0x676661,true);
      if(j%2===0) k.rod(x,1.78,-.04,x,0,-1.28,.071,0x566268,true);
      if(open) {
        for(let t=1;t<=9;t++) k.box(x+t*w/10,1,0,.021,1.91,.023,0x6a7377,true);
        k.box(x+w/2,.91,0,w,gate ? .23 : .041,.067,gate ? 0xd83922 : 0x647279,true);
        if(gate) {
          k.rod(x,.2,0,x+w,1.97,0,.08,0x626568);
          for(let t=0;t<4;t++) k.box(x+(.5+t)*w/4,.91,.05,.38,.225,.05,0xf6efde,true);
        }
      } else {
        k.box(x+w/2,1,0,w-.042,1.91,.073,branded ? 0x19333a : j%4===0 ? 0x83979f : 0xb5bfc2);
        if(i>=6) for(let t=1;t<11;t++) k.box(x+w*t/11,1,.046,.039,1.88,.043,branded ? 0x294449 : 0x9eaeaf,true);
      }
    }
    if(i===7) for(const j of [3.5,17.5,31.5]) k.box(j*w,1.04,.102,9,1.69,1,0xffffff,false,'sign');
  }
}

// Stepped extent of the pours. Each row is an 11 m strip running west
// to east. The front is still open, the rear is at the next storey.
const rows=[
  [-318,-48,164, -30,139, -14,98, 3,60],
  [-307,-42,164, -29,144, -18,116, -6,78],
  [-296,-39,164, -20,144, -17,116, -5,78],
  [-285,-36,146, -11,127, -10,105, 26,61],
  [-274,-32,128, -11,115,   7,103, 26,61],
  [-263,-27,126,  -1,111,  18,94],
  [-252,-22,126,   6,96,   44,82],
  [-241,-17,124,   8,84],
  [-230,-13,110,  28,73],
];
const levels=[BASE,-4.42,-.22,5.35];

function slab(k,i,f,a,b) {
  const z=rows[i][0], y=levels[f], len=b-a;
  const n=Math.ceil(len/9.3), w=len/n, next=rows[i+1];
  for(let j=0;j<n;j++) {
    const x=a+w*(j+.5), val=noise(i+j,f+1);
    const forming=f>0 && (j===n-1 || j===0 || !next?.[1+2*f] || x<next[1+2*f] || x>next[2+2*f]);
    const colour=forming && val<.48 ? 0xd29744 : val<.32 ? 0xb5aea1 : val<.78 ? 0xcac4b7 : 0xbab6b0;
    k.box(x,y-.22,z+5.5,w-.019,.44,10.98,colour);
    if(!f) continue;
    const from=levels[f-1], h=y-from;
    k.box(x,y-.52,z+5.3,.57,.45,10.69,0x998e7c);
    if(forming) {
      k.box(x,y-.32,z+11,w,.44,.17,yellow);
      k.box(x,y+.93,z+11,w,.072,.062,rail);
      for(let m=-1;m<=1;m++) {
        const u=x+w*m/3;
        k.box(u,y+.47,z+11,.08,1.07,.08,steel,true);
        k.box(u,y-.62,z+5.6,.15,.24,11.67,yellow,true);
        for(const v of [3,10]) k.box(u,from+h/2,z+v,.1,h,.1,0x747574,true);
        k.rod(u,from+.25,z+2,u,y-.61,z+10,.074,0x7d7771,true);
      }
    }
  }
}

function structure(k) {
  k.at(0,0);
  rows.forEach((row,i)=>{
    const z=row[0];
    for(let f=0;f<(row.length-1)/2;f++) slab(k,i,f,row[2*f+1],row[2*f+2]);
    for(let x=-46;x<164;x+=9) {
      if(x<row[1]+1 || x>row[2]-1) continue;
      const val=noise(x,z);
      let f=0;
      while(x>row[3+2*f] && x<row[4+2*f]) f++;
      if(f===0 && (i>=7 && x<5 || val<.18)) continue;
      const y=levels[f],top=f===3 ? y+(val<.45 ? .55 : 3.95) : levels[f+1]-(val<.25 ? 2.7 : .36);
      const h=top-BASE;
      k.box(x,BASE+h/2,z+5,.84,h,.84,val<.55 ? concrete : 0xafa99c);
      if(val>.85) {
        const frame=val>.93 ? 0xa62e1e : 0x215e96;
        k.box(x,(y+top)/2,z+5,1.02,top-y,1.05,frame);
        for(let t=y+.3;t<top;t+=.67) k.box(x,t,z+5,1.18,.093,1.15,steel,true);
      }
      for(const d of [-.3,.3]) for(const e of [-.3,.3])
        k.box(x+d,top+.87,z+5+e,.052,1.8,.052,steel,true);
      if(f<2 && val<.33) {
        // Formwork stacks and banded timber bundles between the columns.
        const u=x+3.1,v=z+4;
        for(let r=0;r<4;r++) k.box(u,y+.16+r*.32,v,3.8,.28,1.58,val<.14 ? 0x397aa1 : yellow,true);
        for(const d of [-1.28,1.28]) k.box(u+d,y+.65,v,.085,1.33,1.65,steel,true);
      }
    }
  });
  // Cores with open lift shafts and horizontal pour joints.
  for(const [x,z,h] of [[15,-304,9.3],[88,-282,6.7],[68,-259,3.1],[124,-310,3],[-13,-267,-1]]) {
    for(let y=BASE;y<h;y+=2.15) {
      const t=Math.min(h-y,2.15);
      k.box(x,y+t/2,z,7.36,t-.02,.42,0xaba79e);
      for(const s of [-1,1]) {
        k.box(x+3.5*s,y+t/2,z+2.7,.41,t-.02,5.2,0xb5b2ab);
        k.box(x+2.4*s,y+t/2,z+5.23,2.5,t-.02,.41,0xbfb8ab);
      }
    }
    for(let j=0;j<16;j++) k.box(x-3.3+j*.44,h+.84,z,.06,1.72,.06,steel,true);
    k.box(x,h-.63,z+5.76,8,.28,1.28,yellow);
    k.box(x,h+.4,z+6.32,8,.087,.08,rail);
    for(let j=-3;j<=3;j+=2) k.box(x+j,h-.12,z+6.32,.081,1.15,.08,rail,true);
  }
  // Ramp, with tyre paths, between street and lower slab.
  const end=offset=>95+(6-offset)*37/15;
  for(const [a,b,col,h] of [[-5,5,0xa38a69,0],[-2.2,-1.2,0x85694d,.035],[1.2,2.2,0x866d51,.035]]) {
    k.face([9,BASE+.08+h,-213+a],[95,.04+h,-213+a],[95,.04+h,-213+b],[9,BASE+.08+h,-213+b],col);
    k.face([95,.04+h,-213+a],[end(a),.052+h,-213+a],[end(b),.052+h,-213+b],[95,.04+h,-213+b],col);
  }
  for(const z of [-218,-208]) {
    k.face([9,BASE-.16,z],[95,BASE-.16,z],[95,.04,z],[9,BASE+.08,z],0x705038);
    const x=end(z+213);
    k.face([95,BASE-.16,z],[x,BASE-.16,z],[x,.052,z],[95,.04,z],0x705038);
    k.rod(9,BASE+.25,z,95,.29,z,.37,concrete);
    k.rod(95,.29,z,x,.29,z,.37,concrete);
  }
}

export function pit(k) {
  rim(k);
  fencing(k);
  structure(k);
}
