import {milk,coal,gold,timber,metal,glow,fabric} from './geometry.js';

// Suspended shop-specific scenery, kept behind the glass and clear of the
// threshold. The motifs are geometric drawings in the existing batch.
export function backdrop(g,x,width,s){
  const {p,box,face}=g;
  const range=p.range;
  const half=Math.min(1.86,width*.443);
  const z=1.707;
  const at=(u,h,offset=0)=>[x+half*u,z-offset,h];
  const panel=(y,top,c)=>face(at(-1,y),at(1,y),at(1,top),at(-1,top),c);
  if(['trail','ski','board','team','running','training'].includes(range)){
    const mountains=range==='trail'||range==='ski';
    panel(.19,2.92,p.panel);
    if(mountains){
      for(let j=0;j<3;j++){
        const h=2.78-.31*j;
        const peak=s*(j===1?.36:-.3);
        face(at(-1,h-.96,.01+j*.01),at(peak,h,.01+j*.01),at(1,h-.77,.01+j*.01),at(0,.24,.01+j*.01),g.color(j+1),fabric);
        if(j===0)face(at(peak,h,.014),at(peak+.2,h-.34,.014),at(peak,h-.25,.014),at(peak-.21,h-.38,.014),milk);
      }
    }else{
      for(let j=0;j<4;j++){
        const y=.37+.32*j;
        face(at(-s,y,.015),at(s,y+1.21,.015),at(s,y+1.38,.015),at(-s,y+.17,.015),j===0?p.ink:p.accent);
      }
    }
  }else if(['gown','intimate','linen','leather','suit'].includes(range)){
    const r=half*.88,y=2.78-r*.54;
    panel(.15,y,p.fixture);
    for(let i=0;i<12;i++){
      const arch=(a,m)=>[x+m*Math.cos(a*Math.PI/12),z-.014,y+.54*m*Math.sin(a*Math.PI/12)];
      face(arch(i,0),arch(i,r),arch(i+1,r),arch(i+1,0),p.fixture,timber);
      face(arch(i,r),arch(i,r+.034),arch(i+1,r+.034),arch(i+1,r),gold,metal);
    }
    for(const a of [-1,1])box(x+a*r,z-.014,.21,.033,.042,y-.21,gold,metal);
    box(x,z-.042,2.39,half*1.24,.03,.021,milk,glow);
  }else if(['print','street','urban','jeans','premium','casual'].includes(range)){
    // Offset colour blocks give the two windows different silhouettes.
    const h=range==='print'?2.88:2.53;
    face(at(-s,.21),at(.15*s,.21),at(.15*s,h),at(-s,h),p.panel);
    for(let j=0;j<3;j++){
      const a=-.78+.21*j;
      face(at(s*a,.24,.02),at(s*(a+.13),.24,.02),at(s*(a+.54),h-.13,.02),at(s*(a+.41),h-.13,.02),g.color(j));
    }
  }else if(range==='shoe'&&p.id!==84){
    const c=p.id===101||p.id===120?p.fixture:p.panel;
    panel(.17,2.59,c);
    for(let j=0;j<5;j++){
      const y=1.55+j*.17;
      face(at(-1,y,.024),at(1,y+s*.31,.024),at(1,y+.068+s*.31,.024),at(-1,y+.068,.024),j===2?milk:p.accent,glow);
    }
  }else return;
  for(const a of [-1,1])box(x+a*half*.68,z,.18,.025,.032,4.1,p.fixture,metal);
}

export function lighting(g){
  const {box,d,w,p,face}=g;
  if(p.portal==='tailor'||p.layout==='lounge'||p.range==='charms'){
    const radius=Math.min(.975,w*.133),z=Math.min(d*.4,3.65);
    for(let i=0;i<18;i++){
      const at=(j,r,y)=>[Math.cos(j*Math.PI/9)*r,z+Math.sin(j*Math.PI/9)*r,y];
      face(at(i,radius,3.1),at(i+1,radius,3.1),at(i+1,radius,3.19),at(i,radius,3.19),gold,metal);
      face(at(i,radius,3.1),at(i+1,radius,3.1),at(i+1,radius-.062,3.1),at(i,radius-.062,3.1),milk,glow);
      if(i%6===0){
        const [x,v]=at(i,radius,3.19);
        box(x,v,3.19,.014,.014,1.13,coal,metal);
      }
    }
  }else if(p.layout==='street'||p.layout==='gallery'){
    for(let j=0;j<3;j++){
      const z=2.5+j*1.13;
      const y=3.89-j*.11;
      box(0,z,y,w*.73,.12,.075,j===1?p.accent:milk,glow);
      for(const s of [-1,1])box(w*.36*s,z,y,.043,.04,4.3-y,coal,metal);
    }
  }
}
