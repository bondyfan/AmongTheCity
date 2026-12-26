import { climate } from './climate.js';
import { offroadWheels } from './offroad-contact.js';
import { lookParams, seedAt } from './carlook.js';
import { setCarState } from './carmesh.js';
import { soloPart } from './carinstances.js';
import { YZ } from './motocross/spec.js';
import { mudPart, motoMud } from './mud-material.js';
import { lensHit, updateMudLens } from './mud-lens.js';

export { clearMudLens } from './mud-lens.js';

// Only vehicles actually soiled by this player. Keep drying after parking,
// without attaching transient state to the saved/networked look byte.
const stains = [];
function stain(vehicle, bike) {
  const group = bike ? null : vehicle.mesh;
  const data = new Float32Array(16);
  const r = group?.userData.wheelR ?? .34;
  data[8] = bike ? -YZ.frontF : vehicle.wheels[0].position.z;
  data[9] = bike ? -YZ.rearF : vehicle.wheels[2].position.z;
  data[10] = Math.min(1.35, Math.max(.94, r/.34));
  data[11] = lookParams(vehicle.look).seed*13 + (seedAt(vehicle.x,vehicle.z) & 255)*.037;
  data[15] = +bike;
  const wheels = [], tyres = [], originals = [];
  for (let i=0; i<(bike ? 2 : 4); i++) {
    const w = data.slice();
    w[11] += i*1.73;
    w[12] = bike ? (i ? YZ.rearR : YZ.wheelR) : r;
    wheels.push(w);
  }
  const layer = {data, bodies:new Map()};
  const s = {group, id:vehicle.id, data, wheels, tyres, originals, layer};
  if (bike) motoMud.set(s.id,s);
  else {
    const car = group.userData.carState;
    if (car) {
      car.mud = layer;
      setCarState(group, car.lit, car.brake);
    } else {
      // The unmerged debug model has separate paint and trim meshes.
      for (const mesh of group.userData.hulls) if (!mesh.userData.shotPart) {
        const base = mesh.material;
        layer.bodies.set(mesh, mesh.material = mudPart(base,data));
        (s.legacy ??= new Map()).set(mesh,base);
      }
    }
  }
  stains.push(s);
  return s;
}

function release(s) {
  if (!s.group) {
    motoMud.delete(s.id);
    s.frame?.dispose();
  } else {
    const car = s.group.userData.carState;
    if (car) {
      car.mud = undefined;
      setCarState(s.group,car.lit,car.brake);
    }
    if (s.legacy) for (const [mesh,base] of s.legacy) mesh.material = base;
    for (let i=0; i<s.tyres.length; i++) if (s.tyres[i]) {
      const wheel = s.group.userData.lod.wheels[i];
      if (wheel.material === s.tyres[i]) wheel.material = s.originals[i];
      soloPart(s.group,wheel,false,'mud');
    }
  }
  for (const mat of s.layer.bodies.values()) mat.dispose();
  for (const tyre of s.tyres) tyre?.dispose();
}

function age(s, dt, rain) {
  const d = s.data;
  const loss = dt*(.005 + .041*rain);
  let max = 0;
  for (let i=0; i<8; i++) {
    d[i] = Math.max(0, d[i] - loss);
    max = Math.max(max,d[i]);
  }
  d[14] = Math.max(rain, d[14] - .035*dt);
  for (let i=0; i<s.wheels.length; i++) {
    const w = s.wheels[i];
    w[13] = Math.max(0, w[13] - 1.6*loss);
    w[14] = d[14];
    max = Math.max(max,w[13]);
  }
  return max;
}

export function updateVehicleMud(dt, vehicle, bike, camera) {
  let s, strongest = 0, contact, rolling = false;
  for (let j=stains.length-1; j>=0; j--) {
    const old = stains[j];
    if ((old.group && !old.group.parent) || age(old,dt,climate.rain) <= 0) {
      release(old);
      stains.splice(j,1);
    } else if (old.group ? old.group === vehicle?.mesh : bike && old.id === vehicle?.id) s = old;
  }
  if (vehicle && !vehicle.air && climate.snow < .05) {
    const wheels = offroadWheels(vehicle);
    for (let i=0; i<wheels.length; i++) {
      const w = wheels[i], speed = Math.abs(w.treadSpeed);
      if (!w.grounded || speed < .35) continue;
      rolling = true;
      if (w.mud < .035) continue;
      // Distance turned, including wheelspin. Do not retain borrowed contacts.
      const amount = dt * Math.min(speed,32) * w.mud * (.086 + .095*w.slip);
      if (!s && amount < dt*(.014 + .041*climate.rain)) continue;
      s ??= stain(vehicle,bike);
      const tyre = s.wheels[i], d = s.data;
      const at = (bike ? 2*i : i) + (w.treadSpeed < 0 ? 4 : 0);
      d[at] += (1 - d[at])*(1 - Math.exp(-amount));
      if (bike) d[at+1] = d[at];
      d[14] = Math.min(1,d[14] + amount*3);
      tyre[13] += (1 - tyre[13])*(1 - Math.exp(-amount*2.7));
      tyre[14] = d[14];
      if (!bike && !s.tyres[i]) {
        const mesh = vehicle.wheels[i];
        s.originals[i] = mesh.material;
        mesh.material = s.tyres[i] = mudPart(mesh.material,tyre);
        soloPart(vehicle.mesh,mesh,true,'mud');
      }
      if (camera) {
        const hit = lensHit(w,vehicle,camera);
        if (hit > strongest) { strongest = hit; contact = w; }
      }
    }
  }
  updateMudLens(dt,vehicle,camera,contact,strongest,rolling);
}
