import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { slabBounds } from './platforms.js';

// The open side (+v) faces traffic. Everything below the roof comes from
// this one plan, including glass contacts, model detail and street panels.
export function layout(p) {
  const half=p.w/2, deep=p.d/2, H=p.height;
  const walls=[], benches=[], posts=[];
  const n=p.wide ? Math.max(1,Math.round(p.w/10)) : Math.max(1,Math.round(p.w/5));
  const span=p.w/n;
  for(let i=0;i<n;i++) {
    const u=(i+.5)*span-half;
    const back=p.wide ? -Math.min(deep*.46,1.3) : -deep+.13;
    const w=p.wide ? Math.min(5.4,span*.66) : span-.22;
    const paneCount=Math.max(1,Math.round(w/1.35));
    const a=u-w/2, b=u+w/2;
    const end=Math.min(deep-.12,back+1.48);
    walls.push({a,b,back,end,paneCount});
    const seatWidth=Math.min(3.2,w-.45);
    benches.push({u,v:back+.37,w:seatWidth});
  }
  if (p.wide) {
    const count=Math.max(2,Math.round(p.w/6.6));
    for(let i=0;i<count;i++) posts.push([(i+.5)*p.w/count-half,0]);
  }
  return {half,deep,H,posts,walls,benches};
}

function contacts(f) {
  const p=f._stopShelter, F=new Frame(null,p.x,p.z,p.nx,p.nz);
  const {half,deep,H,posts,walls,benches}=layout(p);
  const pieces=[];
  function piece(a,b,c,d,bot,top) {pieces.push({ring:F.ring(a,b,c,d),bot,top});}
  piece(-half,half,-deep,deep,H,f.h);
  for(const [u,v] of posts) piece(u-.13,u+.13,v-.13,v+.13,0,H);
  for(const {a,b,back,end} of walls) {
    piece(a,b,back-.045,back+.045,0,H);
    if(p.wide || a< -half+.2) piece(a-.05,a+.05,back,end,0,2.38);
    if(p.wide || b>half-.2) piece(b-.06,b+.06,back,end,0,2.38);
  }
  for(const {u,v,w} of benches) piece(u-w/2,u+w/2,v-.24,v+.24,0,.92);
  return pieces;
}

// The mapped ground can be lower than the adjoining raised pavement.
// Pick a single roof level and let the legs run down to the local slabs.
function levels(p,F,stand,ground=0) {
  const at=(u,v)=>stand?.heightAt(...F.xz(u,v)) ?? ground;
  let y=at(0,0);
  for (const u of [-.45,.45]) for (const v of [-.4,.4])
    y=Math.max(y,at(u*p.w,v*p.d));
  return {at,y};
}

function platform(k,F,p,at) {
  const {half,back,front}=slabBounds(p);
  const rows=Math.max(2,Math.ceil(p.w/1.6)), cols=Math.max(2,Math.ceil((front-back)/1.3));
  let prev;
  for(let i=0;i<=rows;i++) {
    const u=-half+2*half*i/rows, line=[];
    for(let j=0;j<=cols;j++) {
      const v=back+(front-back)*j/cols;
      line.push(F.P(u,v,at(u,v)-k.ground+.049));
      if(!i || !j) continue;
      k.set((i+j)%2 ? 0xb9b7ac : 0xb5b3aa,K.paving);
      k.quad(prev[j-1],prev[j],line[j],line[j-1],0,1,0);
    }
    prev=line;
  }
}

function build(k,f,l,ctx) {
  const p=f._stopShelter, F=new Frame(k,p.x,p.z,p.nx,p.nz);
  const {half,deep,H,posts,walls,benches}=layout(p);
  const {at,y}=levels(p,F,ctx?.stand ?? k.terrain,k.ground);
  const roof=y-k.ground+H, top=roof+(f.h-H);
  const metal=p.square ? 0x67777d : 0x32424a;
  const rim=p.square || p.wide ? 0xd2d5cf : 0x43525b;
  const box=(...args)=>F.box(...args,null,true,true);
  k.set(rim,K.metal);
  box(-half,half,-deep,deep,roof,top);
  k.set(metal,K.metal);
  for(const [u,v] of posts) box(u-.135,u+.135,v-.135,v+.135,at(u,v)-k.ground-.38,roof);
  if(l.far) {
    if(!p.wide) for(const u of [-half+.12,half-.12])
      box(u-.055,u+.055,-deep+.07,-deep+.18,at(u,-deep)-k.ground-.22,roof);
    return;
  }
  platform(k,F,p,at);
  const ribs=Math.ceil(p.w/1.38);
  k.set(p.wide ? 0x687781 : 0x879293,K.metal);
  box(-half,half,deep,deep+.014,top-.045,top);
  for(let i=0;i<=ribs;i++) {
    const u=-half+p.w*i/ribs;
    box(u-.017,u+.017,-deep,deep,roof-.028,roof);
  }
  if(p.wide) {
    k.set(0xa6afaf,K.metal);
    for(let i=1;i<5;i++) {
      const v=-deep+2*deep*i/5;
      box(-half,half,v-.02,v+.02,roof-.018,roof);
    }
    for(const [u,v] of posts) {
      k.set(0x253438,K.metal);
      box(u-.175,u+.175,v-.175,v+.175,roof-.48,roof);
      box(u-.22,u+.22,v-.22,v+.22,at(u,v)-k.ground-.16,at(u,v)-k.ground+.19);
    }
  }
  for (const {a,b,back,end,paneCount} of walls) {
    const base=at((a+b)/2,back+.37)-k.ground+.05;
    const head=p.wide ? base+2.42 : roof;
    k.set(metal,K.metal);
    for(let i=0;i<=paneCount;i++) {
      const u=a+(b-a)*i/paneCount;
      box(u-.032,u+.032,back-.033,back+.033,at(u,back)-k.ground-.25,head);
    }
    for(const h of [base+.23,head-.075]) box(a,b,back-.028,back+.028,h,h+.047);
    for(const u of [a,b]) {
      if(!p.wide && Math.abs(u)<half-.2) continue;
      box(u-.038,u+.038,end-.037,end+.037,at(u,end)-k.ground-.22,head);
      for(const h of [base+.23,head-.075]) box(u-.036,u+.036,back,end,h,h+.047);
    }
    if (p.wide) {
      k.set(0xaf845b,K.wood);
      box(a-.055,b+.055,back-.08,end+.055,head-.014,head+.091);
      for(const u of [a,b]) box(u-.062,u+.062,end-.14,end+.045,base-.2,head);
    } else if (b>half-.2 && end-back>1.18) {
      k.set(0x47535a,K.metal);
      box(b-.065,b+.065,back,end,base+.17,head-.04);
    }
    k.set(0xe4ebe7,K.metal);
    for(const h of [base+1.15,base+1.21])
      box(a,b,back-.009,back+.009,h,h+.013);
    k.set(0xfff2d5,K.metal); k.gl=.48;
    F.flat(a+.14,b-.14,end-.25,end-.18,head-.04,false);
  }
  for(const {u,v,w} of benches) {
    const base=at(u,v)-k.ground+.05, a=u-w/2, b=u+w/2;
    k.set(metal,K.metal);
    for(const s of [-1,1]) {
      const x=u+s*w*.37;
      box(x-.042,x+.042,v-.18,v+.18,at(x,v)-k.ground-.19,base+.43);
      box(x-.035,x+.035,v-.225,v-.17,base+.4,base+.93);
    }
    k.set(0xa46939,K.wood);
    for(let i=0;i<4;i++) box(a,b,v-.213+i*.11,v-.114+i*.11,base+.42,base+.47);
    for(let i=0;i<2;i++) box(a,b,v-.23,v-.18,base+.64+i*.15,base+.77+i*.15);
  }
}

export const stopModel={
  id:'public-transport-shelter',build,solids:contacts,
  shellModel:{id:'public-transport-roof',build,far:true},
};

// Use the street atlas for transmission, the second face and sky glints.
// Neither the roof nor the benches create their own draw calls.
export function stopPanels(deco,f,stand,seat=null) {
  const p=f._stopShelter, F=new Frame(null,p.x,p.z,p.nx,p.nz);
  const {half,walls,benches}=layout(p);
  const {at,y}=levels(p,F,stand);
  if (seat) for (const {u,v,w} of benches) {
    if (w>=1.94) seat(...F.xz(u,v),at(u,v)+.52,Math.atan2(p.nx,p.nz),w/2);
  }
  const panel=(name,u,v,h,w,d,dir,back=null)=>{
    const [x,z]=F.xz(u,v);
    deco.panel(name,x,h,z,w,d,...F.dir(...dir),back);
  };
  for (const {a,b,back,end,paneCount} of walls) {
    const base=at((a+b)/2,back+.37)+.05;
    const head=p.wide ? base+2.42 : y+p.height;
    const mid=(base+.27+head-.075)/2, height=Math.max(.35,head-base-.345);
    const step=(b-a)/paneCount;
    for(let i=0;i<paneCount;i++)
      panel('glass',a+step*(i+.5),back,mid,step-.04,height,[0,1],'glass');
    if (p.wide || a< -half+.2)
      panel('glass',a,(back+end)/2,mid,end-back-.04,height,[1,0],'glass');
    if(p.wide || end-back<=1.18) {
      if(p.wide || b>half-.2)
        panel('glass',b,(back+end)/2,mid,end-back-.04,height,[-1,0],'glass');
    } else if(b>half-.2) {
      for(const sign of [-1,1]) panel(sign===1?'ad1':'ad0',b+sign*.069,(back+end)/2,
        mid,Math.min(1.31,end-back-.12),Math.min(1.98,height-.06),[sign,0]);
    }
    panel('timetable',a+step*.5,back+.042,base+1.51,.49,.69,[0,1],'frame');
  }
}
