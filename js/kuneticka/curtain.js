import { K } from '../landmarkskit.js';
import { rubble } from './masonry.js';

// Reuse the tile's citywall polylines, including the eastern bastion and
// the two retaining walls enclosing the uphill return leg. Never bridge the
// breaks in the survey: the road and the stairs pass through those gaps.
export function curtain(b) {
  if(!b.p?.length) return false;
  const [x,z]=b.p[0];
  if(b.k==='retaining') return x>4030 && x<4049 && z> -5387 && z< -5376;
  return b.k==='citywall' && x>3940 && x<4190 && z> -5490 && z< -5300;
}
function southernWing(b) {
  const [x,z]=b.p[0];
  return x<3990 && z> -5380;
}
const height=(b,x,z)=>b.k==='retaining' ? .61 : z> -5344 ? 1.06 : z> -5378 ? 1.55 :
  x<4110 && z> -5418 ? 2.85 : 1.88;
const thickness=b=>b.k==='retaining' ? .265 : .54;
export function walls(k,{barriers,key,terrain}) {
  if(!terrain) return;
  for(const b of barriers??[]) {
    if(b._home!==key || !curtain(b) || southernWing(b)) continue;
    const width=thickness(b);
    for(let i=1;i<b.p.length;i++) {
      const [x,z]=b.p[i-1],[a,c]=b.p[i],L=Math.hypot(a-x,c-z);
      if(L<.01) continue;
      const ux=(a-x)/L,uz=(c-z)/L, nx=-uz,nz=ux;
      const n=Math.ceil(L/3.5);
      const section=t=>{
        const X=x+ux*t,Z=z+uz*t;
        // Average along the run, never over the parallel, lower ditch.
        const h=terrain.heightAt(X,Z);
        const top=height(b,X,Z)+Math.max(h-.48,.5*h+.25*(
          terrain.heightAt(X-ux*4,Z-uz*4)+terrain.heightAt(X+ux*4,Z+uz*4)));
        const point=(w,h)=>[X+nx*w,top+h,Z+nz*w];
        return [point(-width,-19),point(width,-19),point(-width,0),point(width,0),
          point(-width-.08,0),point(width+.08,0),point(-width-.02,.14),point(width+.02,.14)];
      };
      let p=section(-.22);
      k.set(0xae9e87,rubble);
      k.quad(p[0],p[1],p[3],p[2],-ux,0,-uz);
      k.set(0x88755e,K.stone);
      k.quad(p[4],p[5],p[7],p[6],-ux,0,-uz);
      for(let j=1;j<=n;j++) {
        const q=section(j*L/n+.22);
        k.set(0xae9e87,rubble);
        k.quad(p[0],p[2],q[2],q[0],-nx,0,-nz);
        k.quad(p[1],p[3],q[3],q[1],nx,0,nz);
        k.set(0x88755e,K.stone);
        k.quad(p[4],p[6],q[6],q[4],-nx,0,-nz);
        k.quad(p[5],p[7],q[7],q[5],nx,0,nz);
        k.quad(p[6],p[7],q[7],q[6],0,1,0);
        p=q;
      }
      k.quad(p[4],p[5],p[7],p[6],ux,0,uz);
      k.set(0xae9e87,rubble);
      k.quad(p[0],p[1],p[3],p[2],ux,0,uz);
    }
  }
}

export function curtainContact(cell,terrain,pos,radius,above) {
  let hit=false;
  for (const b of cell.barriers??[]) {
    if(!curtain(b)||southernWing(b)) continue;
    const width=thickness(b);
    for(let i=1;i<b.p.length;i++) {
      const [x,z]=b.p[i-1],[a,c]=b.p[i],dx=a-x,dz=c-z;
      const l2=dx*dx+dz*dz;
      if(l2<.0001) continue;
      const t=Math.max(0,Math.min(1,((pos.x-x)*dx+(pos.z-z)*dz)/l2));
      const X=x+t*dx,Z=z+t*dz,ex=pos.x-X,ez=pos.z-Z,d=Math.hypot(ex,ez);
      if(d>=radius+width || above!=null && above>terrain.heightAt(X,Z)+height(b,X,Z)+.14) continue;
      pos.x=X+(radius+width)*(d?ex/d:-dz/Math.sqrt(l2));
      pos.z=Z+(radius+width)*(d?ez/d:dx/Math.sqrt(l2));
      hit=true;
    }
  }
  return hit;
}
