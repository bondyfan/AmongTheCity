import { CHUNK } from '../config.js';

// Ranges refer to the unindexed triangle stream. Read the actual worker
// coordinates after rebasing and quantisation, including the island rims.
const cache=new WeakMap();
const bin=(x,z)=>x*1048576+z;
function contactGrid(group) {
  if(cache.has(group)) return cache.get(group);
  const mesh=group.children.find(m=>m.userData.naturalBanks);
  if(!mesh) {cache.set(group,null);return null;}
  const grid=new Map(),ranges=mesh.userData.naturalBanks;
  const p=mesh.geometry.attributes.position,k=mesh.scale.x;
  const x0=group.position.x+mesh.position.x,y0=group.position.y+mesh.position.y,z0=group.position.z+mesh.position.z;
  for(let i=0;i<ranges.length;i+=2) for(let j=ranges[i];j<ranges[i+1];j+=3) {
    const x=x0+p.getX(j)*k,y=y0+p.getY(j)*k,z=z0+p.getZ(j)*k;
    const dx=(p.getX(j+1)-p.getX(j))*k,dz=(p.getZ(j+1)-p.getZ(j))*k;
    const ex=(p.getX(j+2)-p.getX(j))*k,ez=(p.getZ(j+2)-p.getZ(j))*k;
    const det=dx*ez-ex*dz;
    if(Math.abs(det)<1e-8) continue;
    const tri={x,y,z,ux:ez/det,uz:-ex/det,vx:-dz/det,vz:dx/det,
      dy:(p.getY(j+1)-p.getY(j))*k,ey:(p.getY(j+2)-p.getY(j))*k,
      shoulder:(j-ranges[i])%18<6};
    const l=Math.floor((x+Math.min(0,dx,ex))/3),r=Math.floor((x+Math.max(0,dx,ex))/3);
    const t=Math.floor((z+Math.min(0,dz,ez))/3),b=Math.floor((z+Math.max(0,dz,ez))/3);
    for(let a=l;a<=r;a++) for(let c=t;c<=b;c++) {
      const key=bin(a,c);
      if(!grid.has(key)) grid.set(key,[]);
      grid.get(key).push(tri);
    }
  }
  cache.set(group,grid);
  return grid;
}

export class BankContact {
  constructor(world) { this.world=world; }

  heightAt(x,z) {
    if(!this.world.built) return -Infinity;
    let top=-Infinity;
    const key=bin(Math.floor(x/3),Math.floor(z/3));
    // Each <=30 m piece belongs to its midpoint's chunk. Its ends and
    // the toe may be in a neighbouring cell even with no water of its own.
    for(let i=Math.floor((x-19)/CHUNK);i<=Math.floor((x+19)/CHUNK);i++)
      for(let j=Math.floor((z-19)/CHUNK);j<=Math.floor((z+19)/CHUNK);j++) {
        const group=this.world.built.get(i+','+j);
        if(!group) continue;
        const faces=contactGrid(group)?.get(key);
        if(!faces) continue;
        for(const f of faces) {
          const u=(x-f.x)*f.ux+(z-f.z)*f.uz;
          if(u<-.00001 || u>1.00001) continue;
          const v=(x-f.x)*f.vx+(z-f.z)*f.vz;
          if(v<-.00001 || u+v>1.00001) continue;
          const y=f.y+u*f.dy+v*f.ey;
          if(y>top && (!f.shoulder || y>=this.world.terrain.heightAt(x,z))) top=y;
        }
      }
    return top;
  }

  dryAt(x,z,level) {return this.heightAt(x,z)>=level-.065;}
}
