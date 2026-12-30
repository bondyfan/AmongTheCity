import { at } from '../propkit.js';
import { chunkKey } from '../geo.js';
import { clear, footing } from './ground.js';
import { frame, roll, tag, TAG } from './kit.js';
import { bowl, crate } from './objects.js';

// A chalk sun on a broad, level pedestrian slab in a residential street.
// No new surface is inferred from a point or from an address alone.
export function chalkSun({cell,stand,floor,sink,col},key) {
  const home=cell.buildings?.some(b=>/^(panel|apartments|residential|house|school|kindergarten)$/.test(b.t));
  const play=cell.green?.some(p=>p.t==='playground');
  if(!home && !play) return;
  let best=play ? .34 : .079, site;
  for (const r of cell.roads??[]) {
    if(r._home!==key || r.d || r.br || r.tun || !['footway','pedestrian'].includes(r.t) || !(r.w>=1.8)) continue;
    const i=r.p.length>>1;
    if(!i) continue;
    const [a,b]=r.p[i-1],[c,d]=r.p[i];
    if((a-c)**2+(b-d)**2<5) continue;
    const x=(a+c)*.5,z=(b+d)*.5, score=roll('chalk',x,z)*(r.w<2.2 ? 3.6 : 1);
    if(score>=best || chunkKey(x,z)!==key) continue;
    if(!clear(cell,floor?.city,null,x,z,.52,true)) continue;
    best=score; site={x,z,h:Math.atan2(b-d,c-a)};
  }
  if(!site) return;
  const {x,z,h}=site;
  const sample=floor ? floor.near(x,z,stand) : (i,j)=>stand.heightAt(i,j);
  const y=footing(sample,x,z,.5,stand.heightAt(x,z));
  if(y==null) return;
  const mark=sink.mark(), {P}=frame(sink,col,x,y,z,h);
  const point=(t,r)=>P(Math.cos(t)*r,.008,Math.sin(t)*r);
  function stroke(a,b,width,hex) {
    const dx=b[0]-a[0],dz=b[2]-a[2],m=width*.5/Math.hypot(dx,dz);
    const corner=(p,s)=>{
      const u=p[0]+s*dz*m,v=p[2]-s*dx*m;
      return [u,sample(u,v)+.008,v];
    };
    sink.quad(...corner(a,-1),...corner(b,-1),...corner(b,1),...corner(a,1),...col(hex));
  }
  for(let i=0;i<17;i++) {
    const a=i*Math.PI*2/17, b=(i+1)*Math.PI*2/17;
    stroke(point(a,.25+.012*Math.sin(3*a)),point(b,.25+.012*Math.sin(3*b)),.029,0xf5df76);
    if(i%2===0) stroke(point(a,.307),point(a+.06,.454+.037*Math.sin(3*a)),.031,i%4?0xf0af88:0xffe67b);
  }
  for(const a of [-.084,.084]) stroke(P(a,0,-.095),P(a+.008,0,-.028),.036,0xb6ebf7);
  for(let i=-2;i<2;i++) stroke(P(i*.058,0,.127-i*i*.015),P((i+1)*.058,0,.127-(i+1)**2*.015),.025,0xf1adbc);
  tag(sink,mark,TAG.chalk);
  return 'sun';
}

// A handful of folded leaves caught in the soil just inside the stone
// frame. Interpolate the same two triangles treePitsInto used for the soil.
export function leafFan(sink,x,z,i,P,lift,col,fans) {
  const seed=roll('leaves',x,z);
  if(seed>=.18 || i<.54) return false;
  // The scatter list can contain several stems at the same tree pit.
  if(fans?.some(([a,b])=>(x-a)**2+(z-b)**2<9)) return false;
  fans?.push([x,z]);
  const mark=sink.mark(), side=seed<.09 ? -1 : 1;
  const A=P(-i,-i),B=P(i,-i),C=P(i,i),D=P(-i,i);
  function leafPoint(u,v,a) {
    const s=.5+.5*u/i, t=.5+.5*v/i;
    const y=A[2]*(1-Math.max(s,t))+C[2]*Math.min(s,t)+B[2]*Math.max(0,s-t)+D[2]*Math.max(0,t-s);
    return [A[0]+s*(B[0]-A[0])+t*(D[0]-A[0]),y+lift+.005+a,A[1]+s*(B[1]-A[1])+t*(D[1]-A[1])];
  }
  for(let n=0;n<7;n++) {
    const t=seed*131+n*2.39,c=Math.cos(t),s=Math.sin(t);
    const u=side*(i-.145-.05*Math.sin(n*2)), v=i-.12-.095*n;
    const point=(dx,dz,a=0)=>leafPoint(u+c*dx-s*dz,v+c*dz+s*dx,a);
    const a=point(-.078,0),b=point(.071,0,.014),mid=point(0,0,.019);
    const rgb=col([0xd89a38,0xc45c25,0xf1c15a,0xac702d][n%4]);
    for(const sign of [-1,1]) {
      const tip=point(-.009,sign*.044,.004);
      sink.triFacing(...a,...mid,...tip,0,1,0,...rgb);
      sink.triFacing(...tip,...mid,...b,0,1,0,...rgb);
    }
  }
  tag(sink,mark,TAG.leaf);
  return true;
}

// The facade side of the last table, within the row's footprint and out
// of the chair line. The middle parasol sits on the opposite side.
export function terraceDetail(sink,cell,stand,col,plan,x,z,trade,floor,placed) {
  const k=roll('terrace',x,z);
  const bottles=trade==='pub'||trade==='bar'||trade==='biergarten';
  if(k>=(bottles ? .36 : .29)) return;
  const {spots,fx,fz}=plan, [a,b]=spots[spots.length-1];
  const h=Math.atan2(-fz,fx), r=bottles ? .247 : .15;
  const [u,v]=at(a,b,h,0,.49);
  // A cafe can be mapped both on its building and as a separate point.
  if(placed?.some(([px,pz])=>(px-u)**2+(pz-v)**2<4)) return;
  if(chunkKey(u,v)!==chunkKey(x,z) || !clear(cell,floor?.city,null,u,v,r)) return;
  const sample=floor ? floor.near(a,b,stand) : (i,j)=>stand.heightAt(i,j);
  const y=footing(sample,u,v,r,stand.heightAt(a,b));
  if(y==null) return;
  placed?.push([u,v]);
  const kit=frame(sink,col,u,y,v,h);
  if(bottles) crate(kit,k<.17 ? 0x346342 : 0x993831);
  else bowl(kit,k<.145 ? 0x31789b : 0xb14732);
  return bottles ? 'crate' : 'bowl';
}
