// Lay out display rows once, while surveying the map. The central drive is
// always open. Favour adjacent stalls facing the forecourt rather than
// filling every spare metre with parked vehicles.
import { footprintClear } from '../js/parkspot.js';

function outward(f, x, z, roads) {
  let nearest = Infinity, angle = 0;
  function edge([a,b],[c,d],wall) {
    const u=c-a, v=d-b, l=u*u+v*v;
    if (!l) return;
    const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/l));
    const dx=x-a-t*u, dz=z-b-t*v, dist=Math.hypot(dx,dz);
    if (dist>=nearest) return;
    nearest=dist;
    const s=(dx*v-dz*u<0?-1:1)*(wall?1:-1);
    angle=Math.atan2(s*v,-s*u);
  }
  if (f.o) f.o.forEach((a,i)=>edge(a,f.o[(i+1)%f.o.length],true));
  else for (const r of roads) if (r.d && !r.br) for(let i=1;i<r.p.length;i++) edge(r.p[i-1],r.p[i],false);
  return angle;
}

export function displayRows(city,terrain,f,[x,z],site,delivery) {
  const angle=site?Math.atan2(site.nx,site.nz):outward(f,x,z,city.roads);
  let best;
  const stock = r => r.filter((v,i)=>i>0 && i%3===0 && v).length;
  for (const turn of [0,Math.PI/2,Math.PI/4,-Math.PI/4]) {
    const plan = rowsAt(city,terrain,x,z,angle+turn,delivery,site);
    if (!best || stock(plan) > stock(best)) best=plan;
    if (stock(best)>=4) break;
  }
  if (stock(best)) return best;
  // Constrained city-centre site. Use an accessible delivery space as a
  // single display plinth. The buyer can take over this bay if necessary.
  const a = Math.round(delivery.h*10000);
  const u=(delivery.x-x)*Math.cos(a/10000)-(delivery.z-z)*Math.sin(a/10000);
  const v=(delivery.x-x)*Math.sin(a/10000)+(delivery.z-z)*Math.cos(a/10000);
  return [a,Math.round(u*10),Math.round(v*10),-1];
}

function rowsAt(city,terrain,x,z,angle,delivery,site) {
  const a=Math.round(angle*10000), nx=Math.sin(a/10000), nz=Math.cos(a/10000);
  const fx=delivery.x-4*Math.sin(delivery.h), fz=delivery.z-4*Math.cos(delivery.h);
  const rows=[];
  const pass=(x,z,h)=>footprintClear(city,x,z,h,3.8,2.4,{rails:true,lanes:false});
  for (const v of [3.7,9.5,15.3,21.1,-3.7,-9.5,-15.3,-21.1,26.9,-26.9]) {
    const row={v,stalls:[],score:0};
    for (let i=0;i<16;i++) {
      const u=(i%2?1:-1)*(6.6+3.2*(i>>1));
      const px=x+nz*u+nx*v,pz=z-nx*u+nz*v;
      if (site && Math.abs((px-x)*site.ux+(pz-z)*site.uz)<5 && Math.hypot(px-x,pz-z)<14) continue;
      if (!terrain.ready(px,pz) || !footprintClear(city,px,pz,angle,5.6,3.05,{rails:true})) continue;
      const y=terrain.heightAt(px,pz);
      if ([-2.8,2.8].some(l=>[-1.5,1.5].some(w=>Math.abs(terrain.heightAt(px+nx*l+nz*w,pz+nz*l-nx*w)-y)>.37))) continue;
      // The buyer's handover position and its pull-out must remain empty.
      const reserved = Math.hypot(px-delivery.x,pz-delivery.z)<5.7 || Math.hypot(px-fx,pz-fz)<4.2;
      let sign=v<0?-1:1;
      if (!pass(px+nx*sign*4,pz+nz*sign*4,angle)) {
        sign=-sign;
        if(!pass(px+nx*sign*4,pz+nz*sign*4,angle)) continue;
      }
      // A parking row on the far side of the block is not this dealer's.
      if (!footprintClear(city,(px+x)/2,(pz+z)/2,Math.atan2(px-x,pz-z),Math.hypot(u,v),.5,{lanes:false, rails:true})) continue;
      const prev=row.stalls.some(s=>Math.abs(s.u-u)<3.3);
      row.stalls.push({u, sign, reserved});
      row.score+=(reserved ? .22 : 1)*(prev?1.5:1)/(1+Math.hypot(u,v)*.042);
    }
    if(row.stalls.length) { row.score /= 1 + .06*Math.abs(v); rows.push(row); }
    if (row.stalls.length>=12 && v<15 && row.stalls.filter(s=>!s.reserved).length>=8) break;
  }
  const picked=[], result=[];
  for(const row of rows.sort((a,b)=>b.score-a.score)) {
    if(picked.some(v=>Math.abs(row.v-v)<11.5)) continue;
    picked.push(row.v);
    for(const {u,sign,reserved} of row.stalls) {
      // Decimetres along and out from marker, orientation (0 = visitor bay).
      result.push(Math.round(u*10), Math.round(row.v*10), reserved?0:sign);
      if(result.length>=42) break;
    }
    if(result.length>=36 || picked.length>=3) break;
  }
  return [a,...result];
}
