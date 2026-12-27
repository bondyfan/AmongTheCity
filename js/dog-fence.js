// Intercept a moving visitor on our side of the nearest fence. The
// runner is observed through the same position-only target as the bite AI.
import { yardClear } from './dog-yard-path.js';

const clamp = (x,a,b) => Math.max(a,Math.min(b,x));

function fencePoint(d,walker,f) {
  const ring=d.yard.ring;
  let gap=Infinity, x,z,ux,uz,length,along;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [ax,az]=ring[j], dx=ring[i][0]-ax, dz=ring[i][1]-az;
    const len=Math.hypot(dx,dz);
    if (!len) continue;
    const u=((walker.x-ax)*dx+(walker.z-az)*dz)/len;
    const t=clamp(u,0,len)/len;
    const dist=(walker.x-ax-t*dx)**2+(walker.z-az-t*dz)**2;
    if (dist>=gap) continue;
    gap=dist;
    x=ax; z=az; ux=dx/len; uz=dz/len; length=len; along=u;
  }
  if (!length) return;
  const side=(d.z-z)*ux-(d.x-x)*uz>0 ? 1 : -1;
  const nx=-uz*side,nz=ux*side;
  const inset=.63+.55*d.breed.size;
  const offset=(d.x-x)*nx+(d.z-z)*nz-inset;
  const lateral=f.vx*ux+f.vz*uz;
  // Aim further ahead on the approach, then run beside the visitor.
  const lead=lateral*clamp(.17+offset*.19,.14,.67);
  const end=Math.min(length*.5,inset);
  const u=clamp(along+lead,end,length-end);
  // Stay behind the swept area of folding gates. At acute corners or
  // masonry, move the intercept inward, then back along the same edge.
  for (let i=0;i<5;i++) {
    const slide=i<2 ? 0 : (i%2 ? -1 : 1)*Math.floor(i/2)*inset;
    const depth=inset+(i===1 ? .53 : 0);
    const px=x+ux*(u+slide)+nx*depth, pz=z+uz*(u+slide)+nz*depth;
    if (yardClear(d,px,pz,.04)) {
      f.x=px; f.z=pz;
      return true;
    }
  }
}

export function followFence(d,walker,depth,dt,now,arrived) {
  if (!walker || depth>0 || depth < -4) {
    d.follow=null;
    return;
  }
  const f=d.follow ??= {vx:0,vz:0,px:walker.x,pz:walker.z};
  const dx=walker.x-f.px, dz=walker.z-f.pz;
  f.px=walker.x; f.pz=walker.z;
  if (dt>0) {
    const smooth=1-Math.exp(-dt*13);
    const valid=Math.hypot(dx,dz)<=dt*12;
    f.vx+=((valid ? dx/dt : 0)-f.vx)*smooth;
    f.vz+=((valid ? dz/dt : 0)-f.vz)*smooth;
  }
  const speed=Math.hypot(f.vx,f.vz);
  const approaching=(d.x-walker.x)*f.vx+(d.z-walker.z)*f.vz>0;
  const notice=depth>=-3.1 && speed>2.25 && approaching &&
    Math.hypot(walker.x-d.x,walker.z-d.z)<10;
  if (!f.active && (notice || arrived)) {
    f.active=true;
    f.launch=now+.16;
    d.barksLeft=0;
    d.nav=null;
    d.home ??= {x:d.x,z:d.z};
  }
  if (!f.active) return;
  if (d.atFence || notice) f.until=now+.42;
  if (now>f.until) {
    d.follow=null;
    return;
  }
  if (now>=f.launch && !fencePoint(d,walker,f)) {
    f.x=d.x; f.z=d.z;
  }
  return f;
}
