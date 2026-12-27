import { Euler, Quaternion, Vector3 } from 'three';
import { ARMS, validGun } from '../armory.js';
import { Hands, animateGun } from '../handguns.js';
import { DriverActions } from './actions.js';

const v = new Vector3(), q = new Quaternion(), e = new Euler();

export function passengerRide(p) {
  if (!p || p.boarding || p.exiting || p.doorAnim || p.ragdoll || p.held != null) return;
  if (p.bike?.pillion) return p.bike;
  const c = p.inCar;
  if (p.seat > 0 && c && !c.armourModel && c.reheat === undefined && !c.disposed && !c.gone &&
      !(c.damage >= 1) && (c._body || c.mesh?.userData.body)) return c;
}

export function passengerActions(p, car, eye, spec) {
  const bike = !!car.pillion;
  const heli = car.rotorSpeed !== undefined;
  const body = bike ? p.mesh : heli ? car._body : car.mesh.userData.body;
  const anchor = bike ? {x:0, y:1.75, z:.43} :
    heli ? {x:eye.x, y:eye.y+.79, z:eye.z-.09} : eye;
  const passenger = {
    body, seat:p.seat, bike, heli,
    hint:bike ? 'Miř vedle řidiče nebo za sebe' : anchor.x<0 ? 'Zamiř z levého okna' : 'Zamiř z pravého okna',
    aim(a) {
      const d = a.direction;
      // Do not fire through the pilot, driver, cabin floor or rotor.
      if (bike) {
        if ((d.z < 0 && Math.abs(d.x)<.45) || d.y<-.78) return false;
        if (Math.abs(d.x)>.12 && a.raise===0) a.side=Math.sign(d.x);
        return d.z>.25 || a.side*d.x>.38;
      }
      return d.x*a.side > (heli ? .55 : .32) && (!heli || d.y<.34 && d.y>-.6);
    },
    pose(a,hands) {
      hands.gripSeat(p._cit,a.model,a.side);
    },
  };
  return new DriverActions(car,anchor,spec,passenger);
}

// Replicate a visual grip relative to the avatar. Quantized inputs never
// determine damage, muzzle position or authority over the vehicle.
export function passengerPose(p) {
  const a=p?.driverAction;
  if (!a?.passenger || !a.model?.root.visible || a.car!==passengerRide(p)) return;
  const root=a.model.root;
  p.mesh.worldToLocal(root.getWorldPosition(v));
  p.mesh.getWorldQuaternion(q).invert().multiply(root.getWorldQuaternion(a.rotationCopy ??= new Quaternion()));
  e.setFromQuaternion(q,'YXZ');
  return [a.slot,a.side,...[v.x,v.y,v.z,e.x,e.y,e.z,root.scale.z].map(n=>Math.round(n*100))];
}

export function showPassengerWeapon(r,age) {
  const s=r.state, a=s.grip;
  if (age>600 || !Array.isArray(a) || a.length!==9 || !a.every(Number.isInteger) ||
      !validGun(a[0]) || ARMS[a[0]].rocket || s.gun?.[0]!==a[0] || Math.abs(a[1])!==1 ||
      Math.abs(a[2])>130 || a[3]<30 || a[3]>230 || Math.abs(a[4])>150 ||
      a.slice(5,8).some(n=>Math.abs(n)>315) || a[8]<1 || a[8]>100) return;
  const hands=r.hands??=new Hands();
  const gun=ARMS[a[0]], model=hands.model({slot:a[0],gun});
  const root=model.root;
  r.cit.group.add(root);
  hands.current=model;
  root.position.set(a[2]/100,a[3]/100,a[4]/100);
  root.rotation.set(a[5]/100,a[6]/100,a[7]/100,'YXZ');
  root.scale.z=a[8]/100;
  animateGun(model,{gun, reloadPhase:0},0);
  hands.gripSeat(r.cit,model,a[1]);
}
