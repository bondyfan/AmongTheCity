import { attic,entry,lower,upper } from './layout.js';
import { WOOD,BRASS,LAMP,FABRIC,WINDOW,oak,walnut,gold,black,ivory,half } from './studio.js';

export function plant(k,x,z,y=0,h=1.6) {
  const {pot,rod,ball,random,block}=k;
  pot(x,y+.11*h,z,.31*h,.22*h,.31*h,0x964730,WOOD);
  pot(x,y+.208*h,z,.334*h,.049*h,.334*h,0xbe7249);
  pot(x,y+.232*h,z,.29*h,.01*h,.29*h,0x412c22);
  block(x,z,.29*h,.29*h,y+.36*h,y);
  for(let i=0;i<5;i++) {
    const a=2.4*i,r=h*(.1+.05*random()),u=x+Math.sin(a)*r,v=z+Math.cos(a)*r;
    const top=y+(.57+.36*random())*h;
    rod(x,y+h*.19,z,u,top,v,.016*h,0x5c4d29,0);
    for(let n=0;n<5;n++) {
      const t=a+2.4*n;
      ball(u+.081*h*Math.sin(t),top-.051*n*h,v+.081*h*Math.cos(t),
        .077*h,.025*h,.258*h,[0x326128,0x548638,0x769847,0x2d6839][n%4],
        0,-.96+n*.39,t);
    }
  }
}

export function ivy({ball,random,rod},x,y,z,w) {
  for(let i=0;i<w*3;i++) {
    const u=x-w/2+i/3,drop=.11+random()**3*.79;
    rod(u,y,z,u-.055,y-drop,z,.012,0x2e511e,0);
    for(let s=0;s<drop+.14;s+=.064) {
      const a=s*35;
      ball(u+.097*Math.cos(a),y-s,z+.093*Math.sin(a),.105,.043,.194,
        random()>.5?0x4e7535:0x708840,0,.68,a);
    }
  }
}

export function sofa(k,x,z,len,side=1,y=0,c=0xa13239,pattern=true) {
  const {box,block,ball}=k;
  block(x,z,len,.86,y+.92,y);
  box(x,y+.2,z,len,.31,.8,walnut,WOOD);
  box(x,y+.42,z,len,.22,.85,c);
  box(x,y+.72,z-.31*side,len,.63,.24,c);
  const n=Math.ceil(len/.9);
  for(let i=0;i<n;i++) {
    const u=x+len*((i+.5)/n-.5);
    box(u,y+.77,z-.279*side,len/n-.023,.54,.245,pattern?0xcca991:c,pattern?FABRIC:0,-side*.1);
    ball(u,y+.78,z-.15*side,.043,.043,.026,gold,BRASS);
  }
  for(const s of [-1,1])box(x+s*(len/2-.078),y+.51,z,.16,.49,.87,c);
}

export function table({box,cyl,block},x,z,w=1.22,y=0) {
  block(x,z,w,.73,y+.69,y);
  box(x,y+.645,z,w,.09,.73,oak,WOOD);
  box(x,y+.693,z,w*.65,.01,.698,ivory);
  for(const s of [-1,1]) {
    cyl(x+s*w*.31,y+.31,z,.088,.62,.088,black,BRASS);
    cyl(x+s*w*.31,y+.04,z,.36,.065,.36,black,BRASS);
  }
  cyl(x,y+.747,z,.11,.099,.11,0xfab752,LAMP);
}

export function windowFrame({box,sun},x,z,w,y=0,sign=1) {
  box(x,y+1.63,z,w,1.53,.042,0xadc4d2,WINDOW);
  for(const u of [-.5,0,.5])box(x+u*w,y+1.63,z+sign*.032,.079,1.62,.083,walnut,WOOD);
  for(const h of [.84,1.97,2.4])box(x,y+h,z+sign*.032,w,.089,.092,walnut,WOOD);
  box(x,y+.803,z+sign*.078,w+.13,.088,.19,ivory);
  box(x,y+2.57,z+sign*.18,w+.5,.04,.05,gold,BRASS);
  for(const s of [-1,1])for(let i=0;i<5;i++)
    box(x+s*(w/2-.16+.074*i),y+1.59,z+sign*(.169+.036*(i%2)),.082,1.94,.054,
      i%2?0xa03424:0xd66a48,0,0,s*.14);
  if(!y)sun(x,z,w*.47,.11);
}

export function rail({rod,block},x,z,X,Z,y,Y=y) {
  const count=Math.ceil(Math.hypot(X-x,Z-z)/.156);
  for(let i=0;i<=count;i++) {
    const r=i/count,u=x+r*(X-x),v=z+r*(Z-z),a=y+r*(Y-y);
    rod(u,a,v,u,a+1,v,.029,black);
  }
  for(const h of [.18,.94,1.04])rod(x,y+h,z,X,Y+h,Z,h>1?.071:.038,h>1?gold:black);
  block((x+X)/2,(z+Z)/2,Math.abs(X-x)+.068,Math.abs(Z-z)+.068,Math.max(Y,y)+1.08,Math.min(y,Y));
}

// The lower service flight and the independent pool stairs rise to the lobby.
export const flights=[lower,{x:19.4,start:-1.52,end:3.28,width:1.48}];
export function stairs(k,f) {
  const {box}=k,{x,start,end,width}=f,dz=(end-start)/18;
  for(let i=1;i<=18;i++) {
    const z=start+(i-.5)*dz;
    box(x,i*.175-.052,z,width,.104,Math.abs(dz)+.015,oak,WOOD);
    box(x,i*.175-.012,z-dz*.45,width,.026,.031,gold,BRASS);
  }
  for(const s of [-1,1]) {
    const u=x+s*width*.5;
    rail(k,u,start,u,end,0,3.15);
    k.rod(u,-.01,start,u,3.1,end,.15,black);
  }
}

export function floorY({x,y=0,z}) {
  if(y>=entry-.52 && Math.abs(z-upper.z)<upper.width/2+.03 &&
    x>=upper.start && x<=upper.end)return entry+entry*(x-upper.start)/(upper.end-upper.start);
  if(y>attic-.78 && x>=-5.2 && x<=28.8 && z>=-10.9 && z<=-.18)return attic;
  for(const f of flights) {
    const t=(z-f.start)/(f.end-f.start);
    if(Math.abs(x-f.x)<f.width/2+.03 && t>=0 && t<=1)return 3.15*t;
  }
  if(y<2.35)return 0;
  if(x>=8 && x<=15.5 && z>-.18 && z<=7)return entry;
  if(x>=-5.45 && x<=28.8 && z>=-10.9 && z<=-.18 &&
    (z<=-3.12 || x<=18.66 || x>=26.45))return 3.15;
  if(x>=16.3 && x<=28.1 && z>-.18 && z<=10.55 &&
    (z>=8.33 || x>=26.45 || x<=18.66 || z>=3.28 && x<=(z<=4.51?20.14:19.4)))return 3.15;
  return 0;
}
