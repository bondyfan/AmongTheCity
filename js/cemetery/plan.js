// Lay out the whole plot in its own axes. Clip the candidate indices to the
// requested square, then give each centre to exactly one half-open square.
import { CHUNK } from '../config.js';
import { pointInPolygon, polygonArea } from '../geo.js';

export const SIDE = CHUNK / 5;
const sites = new WeakMap();
const inside = (x,z,f) => pointInPolygon(x,z,f.o) && !f.i?.some(h => pointInPolygon(x,z,h));
function mix(a,b) {
  let n = Math.imul(a,73856093) ^ Math.imul(b,19349663);
  n = Math.imul(n ^ n>>>16,0x7feb352d);
  n = Math.imul(n ^ n>>>15,0x846ca68b);
  return (n ^ n>>>16) >>> 0;
}

export function layout(f) {
  if (sites.has(f)) return sites.get(f);
  // Fourth harmonic lets perpendicular boundary segments vote for the
  // same grid. Tiny zigzags on surveyed walls contribute very little.
  let a=0, b=0, x0=Infinity, x1=-Infinity, z0=Infinity, z1=-Infinity;
  for (let [i,[x,z]] of f.o.entries()) {
    const [u,v] = f.o[(i+1)%f.o.length];
    const t=4*Math.atan2(v-z,u-x), w=Math.hypot(u-x,v-z);
    a+=w*Math.cos(t); b+=w*Math.sin(t);
    x0=Math.min(x0,x); x1=Math.max(x1,x); z0=Math.min(z0,z); z1=Math.max(z1,z);
  }
  const x=(x0+x1)/2, z=(z0+z1)/2, area=Math.abs(polygonArea(f.o));
  const seed=mix(Math.round(x*10),Math.round(z*10));
  const angle=Math.atan2(b,a)*.25 + (z1-z0>x1-x0 ? Math.PI/2 : 0);
  const c=Math.cos(angle), s=Math.sin(angle);
  const site={f,x0,z0,x1,z1,x,z,c,s,area,seed};
  sites.set(f,site);
  return site;
}

// Test the swept width of a road (or an edge of a hole) against the full
// oriented grave, including a segment whose endpoints are both outside.
// Separating axes are the two box axes and the normal to the segment.
function hits(g,l) {
  const x=l.x-g.x, z=l.z-g.z;
  if (Math.abs(x)>l.ex || Math.abs(z)>l.ez) return false;
  const u=x*g.c+z*g.s, v=z*g.c-x*g.s;
  const du=l.dx*g.c+l.dz*g.s, dv=l.dz*g.c-l.dx*g.s;
  const w=g.w+l.margin, d=g.d+l.margin;
  return Math.abs(u)<=w+Math.abs(du) && Math.abs(v)<=d+Math.abs(dv) &&
    Math.abs(u*dv-v*du)<=w*Math.abs(dv)+d*Math.abs(du);
}

export function obstacles(world,x0,z0,side=SIDE) {
  const index=world.city.chunkIndex, seen=new Set(), lines=[], areas=[], others=[];
  const x1=x0+side, z1=z0+side;
  function segment([ax,az],[bx,bz],margin) {
    const r=margin+1.6;
    if (Math.max(ax,bx)<x0-r || Math.min(ax,bx)>x1+r ||
        Math.max(az,bz)<z0-r || Math.min(az,bz)>z1+r) return;
    const dx=(bx-ax)*.5, dz=(bz-az)*.5;
    lines.push({x:ax+dx,z:az+dz,dx,dz,ex:Math.abs(dx)+r,ez:Math.abs(dz)+r,margin});
  }
  function line(points,margin,closed=false) {
    for(let i=1;i<points.length;i++) segment(points[i-1],points[i],margin);
    if(closed) segment(points.at(-1),points[0],margin);
  }
  function obstacle(f,k) {
    if(f._burialDuplicate) return;
    if (k==='green' && !['cemetery','bush','pitch','playground'].includes(f.t)) return;
    if (seen.has(f)) return;
    seen.add(f);
    if (f.o) {
      const site=k==='green' && f.t==='cemetery' ? layout(f) : null;
      if (site) others.push(site);
      else {
        const {x0:a,x1:b,z0:c,z1:d}=layout(f);
        if (b<x0-3 || a>x1+3 || d<z0-3 || c>z1+3) return;
        if(!f._burialHedge) areas.push(f);
      }
      const pad=site ? (site.area<100 ? .18 : .82) : f._burialHedge ? 2 : k==='buildings' ? 1.15 : .32;
      line(f.o,pad,true);
      for(const h of f.i ?? []) line(h,.48,true);
    } else if (f.p?.length) {
      if (k==='trees' || k==='furniture') {
        const pad=k==='trees' ? .85 : /gate/.test(f.k) ? 3.8 :
          /cross|memorial|statue|shrine|monument/.test(f.k) ? 2 : .85;
        segment(f.p[0],f.p[0],pad);
      } else {
        const pad=k==='roads' ? (f.w || 2)*.5+(f.d ? 1.45 : .4) :
          k==='rails' ? 2.4 : k==='brooks' ? (f.w||3)*.5+.65 : .45;
        line(f.p,pad);
      }
    }
  }
  for (let i=Math.floor((x0-18)/CHUNK); i<=Math.floor((x1+18)/CHUNK); i++)
    for (let j=Math.floor((z0-18)/CHUNK); j<=Math.floor((z1+18)/CHUNK); j++) {
      const cell=index.get(i+','+j);
      if (!cell) continue;
      for(const k of ['green','roads','buildings','water','paved','trees','furniture','barriers','rails','brooks','pools'])
        for(const f of cell[k] ?? []) obstacle(f,k);
    }
  world.trunks?.visitTrees?.(x0+side/2,z0+side/2,side*.71+3,(x,z,r)=>segment([x,z],[x,z],r+.35));
  // A nested smaller plot (for example a war cemetery) owns its entire
  // footprint. A cut-out in it remains available to the surrounding plot.
  others.sort((a,b)=>a.area-b.area || a.seed-b.seed);
  return (g,site) => {
    if (!inside(g.x,g.z,site.f)) return false;
    for (const other of others) {
      if (other===site) break;
      if (inside(g.x,g.z,other.f)) return false;
    }
    for (const l of lines) if (hits(g,l)) return false;
    for (const f of areas) {
      // ATC also classifies industrial and railway landuse as "yard".
      // A cemetery can occupy a surveyed enclave in a much larger estate.
      if(f.t==='yard' && layout(f).area>site.area*3) continue;
      if(inside(g.x,g.z,f)) return false;
    }
    return true;
  };
}

function anchor(g,terrain,standing=false) {
  // The unkerbed stone only touches the head end of the plot. Retain
  // the full reserved rectangle for overlap tests, even on a hillside.
  const offset=standing ? -.561 : 0, depth=standing ? .088 : g.d;
  const y=terrain.heightAt(g.x-g.s*offset,g.z+g.c*offset);
  let min=y,max=y;
  for (const u of [-g.w,g.w]) for (const v of [offset-depth,offset+depth]) {
    const h=terrain.heightAt(g.x+g.c*u-g.s*v,g.z+g.s*u+g.c*v);
    min=Math.min(min,h); max=Math.max(max,h);
  }
  if (!(max-min<.48)) return false;
  g.y=max+.035;
  return true;
}

export function planSquare(world,x0,z0,plots) {
  const list=[], free=obstacles(world,x0,z0), x1=x0+SIDE,z1=z0+SIDE;
  const cell=world.city.chunkIndex.get(Math.floor(x0/CHUNK)+','+Math.floor(z0/CHUNK));
  for(const gate of cell?.furniture ?? []) if(gate._burialGate) {
    const [x,z]=gate.p[0], [c,s]=gate._burialGate;
    if(x>=x0 && x<x1 && z>=z0 && z<z1)
      list.push({x,z,c,s,y:world.terrain.heightAt(x,z),form:9,id:41,variant:0,scale:1});
  }
  for (const f of plots) {
    if(f._burialDuplicate) continue;
    const site=layout(f), {seed,c,s,area}=site;
    if (site.x1<=x0 || site.x0>=x1 || site.z1<=z0 || site.z0>=z1) continue;
    const tiny=area<100, narrow=f.rite==='j', war=f.rite==='w';
    const pitch=narrow ? 1.17 : 1.56+(seed%19)/100, depth=narrow ? 2.18 : 3.04+(seed%13)/100;
    const mx=x0+SIDE/2-site.x,mz=z0+SIDE/2-site.z;
    const a=mx*c+mz*s,b=mz*c-mx*s, span=SIDE*.72+1;
    const left=Math.floor((a-span)/pitch), right=Math.ceil((a+span)/pitch);
    for(let row=Math.floor((b-span)/depth);row<=Math.ceil((b+span)/depth);row++) {
      if (area>500 && row%9===0) continue;
      const r=mix(row,seed), sign=row&1 ? -1 : 1;
      const urn=!narrow && !war && (area<10 || r%7===1 || f.rite==='pet');
      const old=narrow || !war && (r>>>12)%4===1;
      for(let col=left;col<=right;col++) {
        if (area>300 && col%11===0) continue;
        const id=mix(col,r);
        if (!tiny && id%100<(war ? 1 : old ? 16 : 8)) continue;
        const u=pitch*col+(tiny ? 0 : (r%61-30)*.009)+(id%11-5)*(old ? .014 : .005);
        const v=depth*row+(id%23-11)*(old ? .018 : .005);
        const x=site.x+c*u-s*v,z=site.z+s*u+c*v;
        if(x<x0 || x>=x1 || z<z0 || z>=z1) continue;
        // Only one of the twin plots is placed, even at a streaming seam.
        const twin=!urn && !old && !war && !tiny && (col+40000)%4===1 && (id>>>12)%5===0;
        if(!urn && !old && !war && !tiny && (col+40000)%4===2 && (mix(col-1,r)>>>12)%5===0) continue;
        const width=twin ? 1.38 : narrow ? .78 : urn ? .81 : 1.04;
        const turn=old ? ((id>>>10)%31-15)*.006 : 0;
        const co=Math.cos(turn)*sign,si=Math.sin(turn)*sign;
        const g={x,z,c:c*co-s*si,s:s*co+c*si,id,site,
          w:width*.51,d:urn ? .55 : narrow ? .82 : 1.065};
        let compact=urn;
        const clear=free(g,site);
        if(!clear && !tiny) continue;
        if(!clear || !anchor(g,world.terrain,narrow)) {
          if(urn || narrow || war) continue;
          g.w=.414; g.d=.55;
          if(!free(g,site) || !anchor(g,world.terrain)) continue;
          compact=true;
        }
        const style=(id>>>9)%100;
        g.form=narrow ? 6 : war ? 7 : compact ? 5 : twin ? 4 :
          style<9 && !f.rite ? 3 : old ? 2 : style<19 ? 8 : style%2;
        g.lit=!narrow && !war && ((id>>>18)%100 < (old ? 10 : 19));
        g.variant=(id>>>23)%3;
        g.scale=war ? 1 : .84+((id>>>12)%37)/100;
        list.push(g);
      }
    }
  }
  return list;
}
