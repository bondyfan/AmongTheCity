import { AdditiveBlending, BoxGeometry, Mesh, MeshBasicMaterial } from 'three';

// A shared volume around the nozzle. Material opacity is zero because
// the radiance and falloff inside the volume are evaluated by WebGPU.
let volume, material;

export function updateExhaust(car) {
  const {userData:u}=car.mesh;
  const a=car.afterfire;
  if (!a || a.age>=a.duration || car.ignition!=='running' || car.damage>=1) {
    if (u.exhaust) u.exhaust.visible=false;
    return;
  }
  if (!u.exhaust) {
    volume ??= new BoxGeometry(.68,.46,1.08).translate(0,.026,.54);
    material ??= new MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,blending:AdditiveBlending});
    const mesh=u.exhaust=new Mesh(volume,material);
    mesh.name='Exhaust plume';
    mesh.position.fromArray(u.tailpipe);
    mesh.userData.exhaustJet={};
    u.lod.near.add(mesh);
  }
  const mesh=u.exhaust, jet=mesh.userData.exhaustJet;
  mesh.visible=true;
  const t=a.age/a.duration;
  const rise=Math.min(1,.54+t*3.1);
  const fade=1-t*t*(3-2*t);
  const ripple=Math.sin(a.phase+13*t);
  jet.power=a.strength*rise*fade*(1+.14*ripple);
  jet.length=(a.rotary ? .84 : .65)*(.34+.66*a.strength)*rise*(1-.37*t)*(1+.09*ripple);
  jet.phase=a.phase+17*t;
  jet.rotary=+a.rotary;
  // The flow is axial at the bore, then deflected by air passing across
  // the car as the tail slides. Never rotate the attachment off the lip.
  jet.cross=Math.max(-.17,Math.min(.17,-(car._lat || 0)*.007));
}
