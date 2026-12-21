import {merchandise} from './stock.js';
import {milk,coal,gold,glow,timber,metal,mirror,hide} from './geometry.js';

export function bottle(g,x,z,h,i,s=1){
  const {p,box,lathe,rod,color}=g;
  const c=color(i),r=p.range;
  if(r==='makeup'&&i%3!==0){
    rod(x,z,h,.027*s,.102*s,coal,hide,6);
    rod(x,z,h+.102*s,.023*s,.031*s,gold,metal,6);
    lathe(x,z,h,[[.133*s,.018*s],[.172*s,.018*s],[.19*s,.011*s,undefined,.007*s],[.19*s,0]],c,hide,6);
  }else if(r==='soap'&&i%2===0){
    for(let j=0;j<3;j++)box(x,z,h+.039*s*j,.133*s,.074*s,.038*s,color(i+j));
    box(x,z,h+.02*s,.051*s,.078*s,.1*s,milk);
  }else if(r==='spa'&&i%2){
    rod(x,z,h,.073*s,.117*s,c,hide,8);
    rod(x,z,h+.117*s,.075*s,.019*s,gold,metal,8);
    box(x,z-.067*s,h+.029*s,.06*s,.008*s,.052*s,milk);
  }else{
    const height=(r==='perfume'?.12:.19)*s,rad=(r==='perfume'?.069:.05)*s;
    const cap=r==='drugstore'?p.panel:gold;
    if(i%3===1)box(x,z,h,rad*2,rad*1.4,height,c,hide);
    else lathe(x,z,h,[[0,rad],[height*.86,rad],[height,rad*.6],[height,0]],c,hide,g.detail?8:6);
    box(x,z-rad*(i%3===1?.71:.937),h+height*.27,rad*1.26,.012,height*.47,milk);
    rod(x,z,h+height,rad*.46,.046*s,cap,metal,6);
    if(g.detail||s>1.4){
      box(x,z-rad*(i%3===1?.71:.937)-.008,h+height*.51,rad*.92,.008,.009*s,coal);
      if(r==='botanic'||r==='drugstore')box(x+.018*s,z,h+height+.046*s,.084*s,.025*s,.017*s,cap);
    }
  }
}

export function beautyWindow(g,x,width,s){
  const {p,box,lathe,rod,solid}=g;
  const l=Math.min(width-.18,3.4);
  const n=Math.max(1,Math.floor(l/.59));
  solid(x,1,.03,l,1.1,1.11);
  if(p.range==='spa'||p.range==='botanic'){
    box(x,1,.03,l,1.01,.64,p.fixture,timber);
    for(let i=0;i<n;i++){
      const a=x+l*((i+.5)/n-.5);
      rod(a,1,.67,.23,.11+.12*(i%3),p.panel,timber,10);
      bottle(g,a,1,.78+.12*(i%3),i+(s<0?1:0),2.4);
    }
    if(p.range==='spa'){
      // A flowering branch above the lacquered gift sets.
      const a=x+s*l*.26;
      lathe(a,1.36,.67,[[0,.104],[.29,.169],[.44,.067]],p.panel,hide,8);
      for(let i=-2;i<=2;i++){
        const b=a+i*.19,y=2.38-.11*Math.abs(i);
        g.face([a,1.36,1],[a+.023,1.36,1],[b+.015,1.36,y],[b,1.36,y],0x412d21,timber);
        for(let j=0;j<4;j++)rod(b-.05+j*.034,1.32,y-.045*(j%2),.057,.09,j%2?milk:0xe7abaf,hide,5);
      }
    }
  }else{
    for(let j=0;j<3;j++){
      const h=.48+j*.28,z=.59+j*.36;
      box(x,z,.03,l,.35,h,p.fixture,timber);
      box(x,z,h+.03,l,.36,.045,j%2?p.accent:milk,glow);
      for(let i=0;i<n*2;i++)merchandise(g,x+l*((i+.5)/(n*2)-.5),z,true,bottle,h+.075,i+j+(s<0?0:2),1.48);
    }
  }
  if(p.range==='perfume'||p.range==='makeup'){
    box(x,1.57,1.27,l*.8,.065,1.37,p.panel);
    box(x,1.529,1.35,l*.72,.02,1.21,0xe2d4cf,mirror);
    for(const s of [-1,1])box(x+s*l*.379,1.515,1.35,.036,.034,1.19,milk,glow);
  }
}

export function beautyRack(g,x,z,l,i){
  const {p,box}=g,high=p.range==='drugstore';
  const h=high?1.69:1.04;
  box(x,z,.03,.74,l,h-.03,p.fixture,timber,true);
  box(x,z,h,.83,l+.02,.063,p.panel);
  for(let j=0;j<(high?4:2);j++){
    const y=.24+j*(high?.36:.41);
    box(x,z,y,.826,l,.042,milk,glow);
    for(let a=0;a<5;a++)box(x,z+l*((a+.5)/5-.5),y+.045,.778,l*.188,.235,g.color(a+j+i));
  }
  for(let j=0;j<3;j++)merchandise(g,x,z+l*(j-1)*.36,true,bottle,h+.063,i+j,1.24);
}

export function stockBeauty(g,x,z,l,i){
  const h=g.p.range==='drugstore'?1.753:1.103;
  const n=Math.min(g.detail?8:5,Math.floor(l/.26));
  for(let j=0;j<n;j++)for(const s of [-1,1]){
    const t=z+l*((j+.5)/n-.5),a=x+s*.221,k=i+(j>>1)+(s>0?2:0);
    if(g.p.range==='drugstore'){
      const y=h+.16+(k%3)*.023;
      g.box(a,t,h,.103,.119,y-h,g.color(k),hide);
      g.box(a,t,y,.064,.052,.033,milk);
      g.box(a+s*.053,t,h+.066,.009,.08,.061,milk);
    }else bottle(g,a,t,h,k);
  }
}
