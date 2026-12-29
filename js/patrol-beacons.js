import * as THREE from 'three';
import { parts } from './police-gear-parts.js';
import { patrolMarkings } from './patrol-markings.js';

// Shared seconds, positive for the red bank and negative for blue. Each
// bank fires twice. Leave enough dark time to separate bursts at 25 fps.
export const beaconPeriod = .48;
export function patrolPulse(seconds) {
  const phase = ((seconds + .008) % beaconPeriod + beaconPeriod) % beaconPeriod;
  const t = phase % (beaconPeriod / 2);
  const second = t >= .114;
  const age = second ? t - .114 : t;
  const edge = Math.min(1, age / .008, ((second ? .074 : .085) - age) / .021);
  if (edge <= 0) return 0;
  const power = edge * edge * (3 - 2 * edge) * (second ? .82 : 1);
  return phase < beaconPeriod / 2 ? power : -power;
}

// One rail and two matching lamp banks. The centre, gaskets, feet and lenses
// stay in the same three draws when the shared emitter materials swap.
export function czechPatrol(surface) {
  const z=.31, x=.354, roof=surface.topAt(z,0), y=roof+.067;
  const frame=parts(), leds=parts();
  const rubber=0x20252d, alloy=0x848f96;
  // Rounded push rails on either side of the number plate. Keep them on
  // the static assembly so they follow the suspension with the shell.
  const nose=surface.z0;
  for (const sign of [-1,1]) {
    const mount=sign*.324;
    frame.box(rubber,.054,.31,.095,mount,.397,nose-.006);
    frame.tube(0x161b22,.03,.301,mount,.4,nose-.052);
    for (const height of [.25,.55]) frame.oval(rubber,.03,.03,.03,mount,height,nose-.052);
    frame.tube(rubber,.019,.36,sign*.494,.462,nose-.016,0,sign*.22,Math.PI/2);
    frame.oval(rubber,.019,.019,.019,sign*.669,.462,nose+.024);
    frame.box(rubber,.033,.036,.105,sign*.665,.462,nose+.072);
  }
  frame.tube(rubber,.023,.646,0,.273,nose-.042,0,0,Math.PI/2);
  const aerial=surface.topAt(1.13,.205);
  frame.tube(rubber,.03,.023,.205,aerial+.009,1.13);
  frame.tube(rubber,.004,.26,.205,aerial+.136,1.163,.26);
  for (const sign of [-1,1]) {
    const footY=surface.topAt(z,.432);
    frame.box(rubber,.094,roof-footY+.033,.16,sign*.432,(roof+footY)/2+.015,z);
    frame.box(alloy,.118,.008,.176,sign*.432,roof+.027,z);
  }
  frame.box(rubber,1.14,.014,.206,0,y-.034,z);
  frame.box(0x454c54,1.14,.01,.205,0,y+.034,z);
  frame.box(0x20252d,.276,.058,.197,0,y,z);
  frame.box(alloy,1.10,.004,.142,0,y+.04,z);
  for(const s of [-1,1]){
    frame.box(0xa6b6bd,.25,.032,.006,0,y,z+s*.099);
    for(let i=0;i<5;i++) frame.box(rubber,.004,.033,.007,i*.048-.096,y,z+s*.101);
  }
  // Faceted reflector cells and LED strips under the thin top cover.
  leds.box(0x737f86,.426,.053,.18,0,0,0);
  for(let i=0;i<6;i++) {
    const cx=(i-2.5)*.07;
    leds.box(0xb3c1cd,.065,.051,.192,cx,0,0);
    for(const s of [-1,1]) {
      leds.box(0x55646f,.059,.037,.005,cx,0,s*.097);
      for(const d of [-1,0,1]) leds.box(0xf7fbff,.013,.024,.007,cx+d*.018,0,s*.1);
    }
  }
  for(const s of [-1,1]) {
    leds.box(0xdce9f2,.01,.045,.17,s*.212,0,0);
    for(let j=0;j<5;j++) leds.box(0x778490,.012,.043,.005,s*.212,0,j*.03-.06);
  }
  const lampMat = (color,intensity) => new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.25, metalness:.26, emissive:color, emissiveIntensity:intensity,
  });
  return {
    ...patrolMarkings(surface),
    bar:frame.geometry(),lamp:leds.geometry(),x,y,z,
    barMat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.27}),
    off:lampMat(0x000000,0),red:lampMat(0xff0813,2.4),on:lampMat(0x093dff,2.8),
  };
}
