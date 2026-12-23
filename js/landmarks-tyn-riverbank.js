// The distant ground is one continuous surface, built from resident surveys.
// The park relief describes the upper surface of the woods on the slope.
// No live tree, collision, photo or additional tile is requested here.
import { pointInPolygon } from './geo.js';
import { hash2 } from './landmarkskit.js';

const inside = (x,z,f) => f.o && pointInPolygon(x,z,f.o)
  && !f.i?.some(hole => pointInPolygon(x,z,hole));
const wooded = f => /^(wood|forest|park|garden|grass|scrub|meadow|orchard)$/.test(f.t);

function cover(world,x,z) {
  const c = world.city.chunkIndex.get(Math.floor(x/120)+','+Math.floor(z/120));
  if (!c) return -1;
  for (const f of c.water ?? []) if (inside(x,z,f)) return -2;
  for (const f of c.green ?? []) if (wooded(f) && inside(x,z,f))
    return f.t === 'wood' || f.t === 'forest' ? -4 : -3;
  return -1;
}

export function riverbank(world, ox, oz, tri) {
  const terrain=world.terrain, canopy=world.canopy;
  const height=(x,z) => terrain.ready(x,z) ? terrain.heightAt(x,z) : 187;
  const P=(x,y,z) => [x-ox,y,z-oz];
  const paths=new Set();

  // Follow the same triangle diagonal as the base surface, even where
  // a narrow switchback crosses a steep hillside between survey samples.
  function surface(x,z) {
    const a=ox+30*Math.floor((x-ox)/30), b=oz+30*Math.floor((z-oz)/30);
    const u=(x-a)/30,v=(z-b)/30;
    return height(a,b)*(1-Math.max(u,v))+height(a+30,b+30)*Math.min(u,v)
      + (u>v?height(a+30,b):height(a,b+30))*Math.abs(u-v);
  }
  function trails(cell) {
    if(!cell?.green?.length)return;
    for (const f of cell.roads??[]) {
      if (paths.has(f) || !f.p || f.br || f.tu || !/^(footway|cycleway|path|steps)$/.test(f.t))continue;
      paths.add(f);
      for(let i=1;i<f.p.length;i++){
        const [x,z]=f.p[i-1],[u,v]=f.p[i];
        const len=Math.hypot(u-x,v-z);
        if(len<2 || len>200 || Math.hypot(x-ox,z-oz)>1580 || cover(world,(x+u)/2,(z+v)/2)>-3)continue;
        const w=Math.min(1.7,(f.w||2)*.55), dx=w*(v-z)/len, dz=w*(x-u)/len;
        const n=Math.ceil(len/9);
        let a,b;
        for(let j=0;j<=n;j++){
          const cx=x+(u-x)*j/n,cz=z+(v-z)*j/n,h=surface(cx,cz)-.65;
          const c=P(cx+dx,h,cz+dz),d=P(cx-dx,h,cz-dz);
          if(j) { tri(a,b,c,-6); tri(c,b,d,-6); }
          a=c;b=d;
        }
      }
    }
  }

  function relief(x,z,wood) {
    const seed=hash2(x,z,31);
    const h=canopy?.ready(x,z) ? canopy.heightAt(x,z) : 0;
    if (h<2 && !wood) return;
    // Sample one patch for each survey cell. Leave the low points
    // open in parkland so the paths and grassy banks remain visible.
    const rise=Math.min(22,Math.max(h,wood?6+7*seed:0));
    const cx=x+(seed-.5)*5, cz=z+(hash2(x,z,5)-.5)*5;
    const ground=height(cx,cz), top=ground+rise;
    const r=5+Math.min(5,rise*.36);
    // Unit directions on each patch interpolate across triangle edges.
    // This is a continuous canopy at distance, with no individual trunks.
    const tip=[...P(cx,top,cz),0,1,0];
    const tone=-4.1-.85*hash2(x,z,17);
    let a,b;
    for (let i=0;i<=5;i++) {
      const phi=(i%5)*Math.PI*2/5+seed*3;
      const nx=Math.cos(phi), nz=-Math.sin(phi);
      const side=r*(.91+.23*hash2(x,z+i%5,11));
      const dx=nx*side, dz=nz*side;
      const p=[...P(cx+dx,ground-4,cz+dz),nx,-.72,nz];
      const q=[...P(cx+dx*.84,top-r*(.21+.28*hash2(x+i%5,z,9)),cz+dz*.84),
        nx,.32,nz];
      if (i) {
        tri(a,p,q,tone);
        tri(a,q,b,tone);
        tri(b,q,tip,tone);
      }
      a=p; b=q;
    }
  }

  return (x,z) => {
    trails(world.city.chunkIndex.get(Math.floor(x/120)+','+Math.floor(z/120)));
    const points=[];
    for(let i=0;i<=4;i++) for(let j=0;j<=4;j++) {
      const a=x+i*30,b=z+j*30;
      points.push(P(a,height(a,b)-1.4,b));
    }
    for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
      const a=x+i*30,b=z+j*30,k=i*5+j;
      const type=cover(world,a+15,b+15);
      tri(points[k],points[k+1],points[k+6],type);
      tri(points[k],points[k+6],points[k+5],type);
      if(type>-3 || Math.hypot(a-ox,b-oz)>1720)continue;
      const step=Math.hypot(a-ox,b-oz)>1350?30:15;
      for(let m=step/2;m<30;m+=step) for(let n=step/2;n<30;n+=step)
        relief(a+m,b+n,type===-4);
    }
  };
}
