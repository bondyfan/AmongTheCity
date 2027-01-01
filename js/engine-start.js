import { engineKey, engineKind } from './enginekinds.js';

// Tuned separately from acceleration and torque. Lift is rpm above idle,
// rise and return are milliseconds from catch and peak respectively.
// Rock is peak mount response in milliradians, hz the rebound frequency.
// A transverse engine mostly pitches the shell, a longitudinal one rolls it.
const starts = {
  fabia:    { lift:830, rise:215, settle:1290, rock:7.7, hz:4.7 },
  golf4:    { lift:710, rise:250, settle:1160, rock:6.3, hz:4.1 },
  octavia:  { lift:760, rise:205, settle:1140, rock:5.2, hz:4.5 },
  octaviaCombi: { lift:740, rise:220, settle:1190, rock:5.0, hz:4.3 },
  miniHatch:    { lift:850, rise:210, settle:1120, rock:7.3, hz:4.9 },
  compactSUV:   { lift:730, rise:230, settle:1230, rock:6.1, hz:4.0 },
  short4x4:     { lift:690, rise:260, settle:1270, rock:7.2, hz:3.9, longitudinal:true },
  bmw:      { lift:980, rise:185, settle:1340, rock:5.8, hz:4.2, longitudinal:true },
  mercedes: { lift:720, rise:240, settle:1500, rock:4.3, hz:3.6, longitudinal:true },
  silvia:   { lift:1040,rise:175, settle:1190, rock:7.1, hz:4.6, longitudinal:true },
  rx7:      { lift:1130,rise:160, settle:1310, rock:4.1, hz:5.3, longitudinal:true },
  picasso:  { lift:480, rise:285, settle:1200, rock:8.2, hz:3.8 },
  ranger:   { lift:570, rise:255, settle:1400, rock:9.2, hz:3.6, longitudinal:true },
  van:      { lift:530, rise:295, settle:1340, rock:9.6, hz:3.4 },
  truck:    { lift:380, rise:350, settle:1530, rock:8.7, hz:3.1, longitudinal:true },
  semi:     { lift:340, rise:395, settle:1640, rock:9.1, hz:2.8, longitudinal:true },
  bus:      { lift:360, rise:370, settle:1570, rock:5.6, hz:2.9, longitudinal:true },
};
const profile = kind => starts[kind] ?? starts[engineKey(kind)];

// The starter recording, the hand and the ignition deadline share this clock.
export function crankTime(kind) {
  const spec = engineKind(kind);
  if (!spec) return 0;
  return spec.air ? 1370 : spec.eng.diesel ? 1120 : spec.eng.cyl === 6 ? 780 : 890;
}

// The vehicle packet already carries a 0..1 fast idle. Give it a rounded
// crest and let the revs drop quickly at first, then ease down to true idle.
export function startFlare(kind, ms) {
  const p = profile(kind);
  if (!p || ms < 0 || ms >= p.rise+p.settle) return 0;
  if (ms < p.rise) return .08 + .92*Math.sin(ms/p.rise*Math.PI/2);
  const x = (ms-p.rise)/p.settle;
  return (1-x)**3 * (1+3*x);
}

// Use one voice and one tachometer reading. The driver's pedal can always
// exceed the fast idle. No drive torque or synthetic throttle is applied.
export function startRevs(drive, kind, flare) {
  const p = profile(kind);
  if (!p) return;
  drive.rpm = Math.max(drive.rpm, drive.B.idle + p.lift*flare);
  drive.load = Math.max(drive.load, drive.B.idleLoad + .46*flare*flare);
}

// Applied to the newly posed shell, after the suspension and flat tyres.
// Keep the original bed inclination available to loose cargo. Never write
// to the suspension, contact patches, car transform or collision state.
export function rockOnStart(car, body, now) {
  const kind = car.armourDrive?.engine ?? car.kind;
  const p = profile(kind);
  if (!p || !car.fireAt || car.proxy) return;
  const t = (now-car.fireAt)/1000;
  let impulse;
  if (car.ignition === 'cranking') {
    // Compression beats match the starter motor's spin-up and fade just
    // before the catch. An interrupted crank never gets the larger kick.
    const run = t+crankTime(kind)/1000-.045;
    if (run <= 0 || t >= 0) return;
    const {eng,air} = engineKind(kind);
    const revs = (air ? 2.85 : eng.diesel ? 3.25 : 3.95)*(run+Math.expm1(-28*run)/28);
    const beats = revs*(eng.rotors ?? eng.cyl/2);
    impulse = .29*Math.min(1,run*12,-t*18)*Math.sin(2*Math.PI*beats);
  } else {
    if (car.ignition !== 'running' || t < 0 || t >= 1) return;
    const phase = t*p.hz;
    impulse = Math.sin(2*Math.PI*phase)*Math.exp(-1.48*phase)*Math.min(1,5*(1-t));
  }
  const tilt = impulse*p.rock*.001;
  const bed = body.userData.bedTilt ??= {};
  bed.active = true;
  bed.x = body.rotation.x;
  bed.z = body.rotation.z;
  body.rotation.x += tilt*(p.longitudinal ? .18 : .82);
  body.rotation.z += tilt*(p.longitudinal ? 1 : .42);
  body.position.y += tilt*.42;
}
