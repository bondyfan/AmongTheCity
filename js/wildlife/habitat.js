import { chunkKey, pointInPolygon } from '../geo.js';

export const TILE=84;
export function noise(i,j,k=0) {
  let n=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(k,2246822519);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

function contains(f,x,z) {
  return f.o && pointInPolygon(x,z,f.o) && !f.i?.some(h=>pointInPolygon(x,z,h));
}

export function forestAt(world,x,z) {
  const cell=world.city.chunkIndex.get(chunkKey(x,z));
  return !!cell?.green?.some(f=>(f.t==='wood' || f.t==='forest') && contains(f,x,z));
}

const near=[];
export function clearGround(world,x,z,y,pad) {
  if (!Number.isFinite(y) || world.forest?.solid(x,y+.28,z,pad) || world.antiStrike?.solid(x,y+.4,z) ||
      world.buildingHitAt?.(x,y+.6,z) || world.interiors?.occupied?.(x,y+.5,z,pad)) return false;
  const cell=world.city.chunkIndex.get(chunkKey(x,z));
  if(!cell || cell.water?.some(f=>contains(f,x,z))) return false;
  const n=world.trunksNear?.(x,z,pad+.75,y+.5,near,false) ?? 0;
  for (let i=0;i<3*n;i+=3)
    if ((x-near[i])**2+(z-near[i+1])**2<(pad+near[i+2])**2) return false;
  return true;
}

export function speciesAt(n) {
  return n<.453 ? 'roe' : n<.695 ? 'stag' : n<.794 ? 'hare' : n<.876 ? 'rabbit' :
    n<.964 ? 'boar' : n<.992 ? 'wolf' : 'bear';
}

// Deterministic territories. Herds use a small stagger, never one shared
// point. Require real forest polygons, excluding parks, water and clearings.
export function territory(world,i,j) {
  const roll=k=>noise(i,j,k);
  if(roll(1)>.67) return [];
  const species=speciesAt(roll(2));
  const size=species==='roe' ? 1+Math.floor(roll(3)*2.65) : species==='stag' && roll(3)<.32 ? 2 : 1;
  const x=(i+.18+.64*roll(4))*TILE, z=(j+.18+.64*roll(5))*TILE;
  if (!forestAt(world,x,z) || world.terrain.ready?.(x,z)===false) return [];
  const result=[];
  for(let m=0;m<size;m++){
    const angle=roll(6)*6.283+m*2.35;
    for(let k=0;k<4;k++){
      const px=x+Math.sin(angle+k*.45)*(m*4.8+k*2.3),pz=z+Math.cos(angle+k*.45)*(m*4.8+k*2.3);
      if(!forestAt(world,px,pz)) continue;
      const s=world.surfaceY(px,pz);
      if(s.road || !clearGround(world,px,pz,s.y,.57) || result.some(a=>Math.hypot(px-a.x,pz-a.z)<3)) continue;
      result.push({species,id:'w'+i+','+j+'/'+m,x:px,z:pz,y:s.y,heading:angle,scale:.88+roll(7+m)*.18});
      break;
    }
  }
  return result;
}

// Sample a path across the road ahead of the driver, without tracking the
// car after departure. Braking, swerving, or slowing down avoids the animal.
export function crossing(world,c,random) {
  if(!(c.speed>6) || !world.surfaceY(c.x,c.z,c.y).road) return;
  const co=Math.cos(c.heading),si=Math.sin(c.heading);
  const ahead=Math.min(76,Math.max(20,c.speed*(1.55+random()*.93)));
  const x=c.x-si*ahead,z=c.z-co*ahead;
  const middle=world.surfaceY(x,z,c.y);
  if(!middle.road || Math.abs(middle.y-c.y)>ahead*.17) return;
  const roadY=middle.y;
  const sign=random()<.5 ? -1 : 1, distance=13+random()*5;
  const dx=co*sign,dz=-si*sign;
  if(!forestAt(world,x-dx*distance,z-dz*distance) ||
      !forestAt(world,x+dx*distance,z+dz*distance)) return;
  let last=roadY;
  for(let j=-15;j<=15;j++) {
    const t=j*distance/15,px=x+dx*t,pz=z+dz*t;
    const s=world.surfaceY(px,pz,last);
    if((j===-15 && s.road) || Math.abs(s.y-roadY)>3.2 || (j>-15 && Math.abs(s.y-last)>.86) ||
       !clearGround(world,px,pz,s.y,.21)) return;
    last=s.y;
  }
  const species=speciesAt(random()*.965);
  return {x:x-dx*distance,z:z-dz*distance,heading:Math.atan2(-dx,-dz),distance,
    speed:6.5+random()*3.4,scale:.91+random()*.14,species};
}
