import { damageCar } from '../shot-car.js';
import { ANIMALS } from './species.js';

const mass = { roe:26, stag:158, hare:3, rabbit:1.75, boar:94, bear:176, wolf:37 };

// Clip the relative motion against the swept vehicle box. Both the car and
// the animal may cross a lane between successive simulation samples.
export function contact(a, car, prev) {
  const cy=car.y ?? car.mesh?.position?.y;
  if (!Number.isFinite(cy) || car.ghost || car.proxy || car.mesh?.visible===false ||
      Math.abs(car.speed)<1.9 || Math.abs(a.x-car.x)>20 || Math.abs(a.z-car.z)>20) return;
  const r=ANIMALS[a.species].width*.58*a.scale;
  const length=(car.len ?? 4.5)/2, width=(car.wid ?? 1.8)/2;
  const dx=a.x-car.x, dz=a.z-car.z;
  const c=Math.cos(car.heading),s=Math.sin(car.heading);
  const x=dx*c-dz*s, z=dx*s+dz*c;
  // A teleport or a respawn is never a segment across town.
  const swept=prev && Math.hypot(car.x-prev.x,car.z-prev.z)<12;
  const px=swept ? a.px-prev.x : dx, pz=swept ? a.pz-prev.z : dz;
  let enter=0,exit=1;
  function slab(start,end,radius) {
    if (Math.abs(end-start)<1e-6) return Math.abs(end)<=radius;
    const i=(-radius-start)/(end-start),j=(radius-start)/(end-start);
    enter=Math.max(enter,Math.min(i,j));
    exit=Math.min(exit,Math.max(i,j));
    return enter<=exit;
  }
  if (!slab(px*c-pz*s,x,width+r) || !slab(px*s+pz*c,z,length+r)) return;
  const y=a.y-cy;
  if(y<-.6 || y>(car.tallY ?? car.height ?? 1.55)) return;
  const front=car.speed>0 && (px*s+pz*c)*(1-enter)+z*enter < -length*.58;
  return {front,offset:Math.max(-1,Math.min(1,x/width)),speed:Math.abs(car.speed)};
}

// Use the windscreen triangles and the normal pane damage/repair path,
// including the remote driver's marks. Glass channels vary between bodies.
export function windscreen(car, offset, stages) {
  const m=car.mesh?.userData?.lod?.near.children.find(part=>part.geometry?.userData?.panes);
  if (!m) return;
  const g=m.geometry, p=g.attributes.position, n=g.attributes.normal;
  const i=g.userData.panes.findIndex(pane=>pane.view==='top' || pane.view==='front');
  if (i<0) return;
  const {start,end,view}=g.userData.panes[i];
  const sign=view==='top' ? 1 : -1;
  const pane={i,sign,key:i+'/'+sign};
  let changed=false;
  for(let stage=0;stage<stages;stage++) {
    if (car.panes?.[pane.key]?.hits.length>=3) break;
    let best=Infinity,at=-1;
    const targetX=offset*.55+stage*.06;
    for(let j=start;j<end;j++){
      const d=Math.abs(p.getX(j)-targetX)+Math.abs(p.getY(j)-1.12-stage*.06);
      if(d<best){best=d;at=j;}
    }
    if(at<0) break;
    const xyz=v=>[v.getX(at),v.getY(at),v.getZ(at)];
    damageCar({object:car,pane,localHit:{p:xyz(p),n:xyz(n)}});
    changed=true;
  }
  if(changed) return pane;
}

export function strikeVehicle(a,car,h) {
  const kg=mass[a.species]*a.scale**3;
  const severity=Math.min(1.05,kg**.64*h.speed**1.65/6200);
  const lateral=h.offset || (Math.sin(a.heading-car.heading)<0 ? 1 : -1);
  const v=car.speed;
  const through=h.front && kg>15 && h.speed>11 && car.len<6.2;
  const stages=through ? severity>.48 || h.speed>26 ? 3 : severity>.18 ? 2 : 1 : 0;
  const pane=stages ? windscreen(car,h.offset,stages) : undefined;
  car.damage=Math.min(1.2,(car.damage||0)+severity);
  car.speed*=1-Math.min(.45,kg/(kg+560)+severity*.14);
  car.heading+=lateral*severity*.126;
  car._rammedT=Math.max(car._rammedT||0,.25+severity);
  // A grazing side hit sends it outwards. A frontal hit carries it over
  // the bonnet before the first bounce. Light animals stay below the sill.
  const c=Math.cos(car.heading),s=Math.sin(car.heading);
  const forward=v*(h.front ? .7 : .23), side=lateral*Math.min(6,h.speed*.26);
  return {pane,severity, vx:-s*forward+c*side,vz:-c*forward-s*side,
    vy:Math.min(7,h.speed*(kg<8 ? .074 : h.front ? .29 : .12)), spin:lateral*4};
}
