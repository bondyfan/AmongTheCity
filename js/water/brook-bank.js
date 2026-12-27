import { MOBILE } from '../mobile.js';
import { CHUNK } from '../config.js';
import { SURF } from '../surfaces.js';
import { jitter, sat, ease } from './brook.js';

// Low, irregular cobbles. Sink their widest ring into the gravel. The
// height above the waterline also controls snow retention on the crown.
function stone(sink,x,y,z,r,water,seed){
  const count=r>.16?8:5, yaw=6.28*seed, c=Math.cos(yaw), s=Math.sin(yaw);
  const h=r*(.35+.54*seed);
  const warm=jitter(seed*65536,72);
  const light=(.073+.19*jitter(seed*65536,93))*(.48+.52*ease((y+h-water)*4));
  const color=[light*(.88+.34*warm),light,light*(1.09-.36*warm)];
  const base=[],rim=[];
  const top=[x+.21*r*c,y+h,z+.21*r*s];
  for(let j=0;j<count;j++){
    const a=6.283185307*j/count, k=.8+.24*jitter(j,seed*65432);
    const u=Math.cos(a)*r*k, v=Math.sin(a)*r*k*(.53+.32*warm);
    const dx=u*c-v*s, dz=v*c+u*s;
    base.push([x+dx,y-.53*r,z+dz]);
    const b=.65+.23*jitter(seed*65234,j);
    rim.push([x+b*dx,y+h*(.39+.32*jitter(j,seed*64894)),z+b*dz]);
  }
  const lane=sink.ln.length;
  for(let j=0;j<count;j++){
    const i=(j+1)%count;
    sink.quad(...base[i],...base[j],...rim[j],...rim[i],...color);
    sink.tri(...rim[i],...rim[j],...top,...color);
  }
  for(let j=lane;j<sink.ln.length;j+=2){
    const i=3*j/2;
    const dx=sink.pos[i]-x,dy=(sink.pos[i+1]-y)*1.32,dz=sink.pos[i+2]-z;
    const soft=.76/Math.max(.0001,Math.hypot(dx,dy,dz));
    let nx=sink.nrm[i]*.24+dx*soft,ny=sink.nrm[i+1]*.24+dy*soft,nz=sink.nrm[i+2]*.24+dz*soft;
    const weight=1/Math.hypot(nx,ny,nz);
    sink.nrm[i]=nx*weight;sink.nrm[i+1]=ny*weight;sink.nrm[i+2]=nz*weight;
    sink.ln[j]=ease((sink.pos[i+1]-water-.014)*6);
    sink.ln[j+1]=-2;
  }
  return y+h;
}

function rush(sink,x,y,z,r,id,sparse,clump){
  const tan=jitter(id,335);
  const count=sparse?5:clump?16:10;
  for(let j=0;j<count;j++){
    const a=2.4*j+id, c=Math.cos(a), s=Math.sin(a);
    const h=r*(.46+.72*jitter(id,j)),w=.006+.012*random(j),lean=(.29+.84*random(j+2))*h;
    const px=x+.084*c,pz=z+.084*s;
    const k=.48+.68*random(j+3);
    const lane=sink.ln.length;
    const rgb=[(.058+.082*tan)*k,(.132+.065*tan)*k,.027*k];
    sink.tri(px+s*w,y-.051,pz-c*w,px-s*w,y-.051,pz+c*w,
      px+c*lean,y+h*(1.12-.42*random(j+2)),pz+s*lean,...rgb);
    for(let i=lane;i<sink.ln.length;i+=2){
      const b=3*i/2, tip=sat((sink.pos[b+1]-y)/h);
      sink.ln[i]=tip;
      sink.ln[i+1]=-5;
      // Soft light through a tuft. Upright blades must not flip from
      // black to yellow when the camera crosses a triangle.
      sink.nrm[b]=.6*c;sink.nrm[b+1]=.8;sink.nrm[b+2]=.6*s;
      for(let j=0;j<3;j++)sink.col[b+j]*=.54+.6*tip;
    }
  }
  function random(j){return jitter(id,j,19);}
}

export function dressBanks(sink,banks,bed,shade,wet,{x0,z0},sparse=MOBILE){
  const stones=new Map(),key=(x,z)=>Math.floor(x)*1048576+Math.floor(z);
  for(const a of banks){
    const {q,px,pz,y}=a;
    if(px>=x0+CHUNK || pz>=z0+CHUNK)continue;
    const i=Math.round(px*32),j=Math.round(pz*32);
    const rate=jitter(i,j,74);
    const patch=.5+.24*Math.sin(px*1.94+pz*.73)+.25*Math.cos(pz*2.7-px*.43);
    // Sedges colonise damp bends in groups, leaving open shingle in
    // between. Keep a clear channel and avoid a continuous reed fence.
    const clump=q.wide && q.k>.08 && q.k<.69 &&
      .48*Math.sin(.82*px+.53*pz)+.52*Math.cos(.42*pz-.35*px)+.28*patch>.54;
    if((clump || q.k>.17) && rate<(clump?.53+.38*patch:.04+.96*patch*patch)*(sparse ? .52 : 1)){
      sink.at(SURF.forest);
      rush(sink,px,y,pz,(clump?.23:.104)+.29*jitter(i,j,26),Math.floor(65535*rate),sparse,clump);
      continue;
    }
    const gravel=sat(.23+q.gravel*.63+.51*patch-1.35*q.depth-.51*q.k);
    if(jitter(i,j,94)>gravel*(sparse ? .39 : .67) || q.k>.81)continue;
    const r=Math.min(.37*q.w,.056+.287*jitter(i,j,35)**2+.083*q.grade);
    if(y+r*1.02<q.water || wet?.(px,pz))continue;
    sink.at(SURF.gravel);
    const x=px+r*(jitter(i,j,23)-.5),z=pz+r*(jitter(i,j,13)-.5);
    const top=stone(sink,x,y,z,r,q.water,jitter(i,j,75));
    if(top>q.water && q.shore<.18 && r>.10){
      const k=key(x,z);
      (stones.get(k)??stones.set(k,[]).get(k)).push({x,z,r,dx:q.tx,dz:q.tz});
    }
  }
  if(!stones.size)return;
  // Each downstream tongue is bounded in world metres. Do not mark the
  // whole reach as white water when one stone breaks the surface.
  for(let i=0;i<bed.length;i+=3){
    const x=bed[i],z=bed[i+2];
    let wake=0;
    for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
      const group=stones.get(key(x+u,z+v));
      if(!group)continue;
      for(const s of group){
        const dx=x-s.x,dz=z-s.z;
        const along=dx*s.dx+dz*s.dz,side=Math.abs(dx*s.dz-dz*s.dx);
        if(along<-.24 || along>.98 || side>.53)continue;
        wake=Math.max(wake,sat((along+.24)*4)*sat(1-along)*sat(1-side/(s.r+.23)));
      }
    }
    const margin=Math.min(x-x0,z-z0,x0+CHUNK-x,z0+CHUNK-z);
    shade[i/3]=Math.round(wake*255*ease(margin/.55));
  }
}
