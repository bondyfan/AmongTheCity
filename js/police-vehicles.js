import { parts } from './police-gear-parts.js';

// Fixed artwork only. police-gear owns the moving pivots and vehicle lifetime.
const right = Math.PI / 2;
const sides = [-1, 1];
const black = 0x14191c, rubber = 0x1b2024, steel = 0x586165, bolt = 0x9ca6a6;
const forest = 0x464f37, moss = 0x6a764c, sand = 0x968969, dark = 0x2d372f;
const navy = 0x202933, slate = 0x374658, glass = 0x1a303a, sky = 0x53778a;
const white = 0xd9e4e6, red = 0xc53526, amber = 0xeb9222;

function marking(a, x, y, z) {
  a.box(white, .012, .075, .23, x, y+.037, z);
  a.box(red, .012, .075, .23, x, y-.037, z);
  a.box(0x244d92, .016, .15, .076, x, y, z-.08);
}

export function tyre() {
  const a = parts();
  a.tube(rubber, .465, .32, 0, 0, 0, 0, 0, right);
  a.tube(black, .355, .341, 0, 0, 0, 0, 0, right);
  a.tube(steel, .26, .351, 0, 0, 0, 0, 0, right);
  a.tube(black, .196, .36, 0, 0, 0, 0, 0, right);
  a.tube(steel, .116, .38, 0, 0, 0, 0, 0, right);
  for (let i = 0; i < 16; i++) {
    const t = i*Math.PI/8, c = Math.cos(t), s = Math.sin(t);
    a.box(rubber, .35, .033, .117, 0, .464*c, .464*s, t);
    if (i%2 === 0) a.box(bolt, .388, .028, .028, 0, .158*c, .158*s, t);
  }
  return a.geometry();
}

export function carrier(army) {
  const a = parts();
  const base = army ? forest : navy, trim = army ? moss : slate;
  const roof = army ? 2.12 : 2.36;
  a.box(black, 1.62, .46, 4.81, 0, .68, 0);
  a.box(base, 1.94, .59, 2.18, 0, .828, 0);
  a.plate(trim, 2.11, .38, 5.02, 0, 1.21, 0, 2.02, 4.77, .12);
  a.plate(base, 2.03, roof-1.38, 3.72, 0, (roof+1.38)/2, .65, army?1.66:1.88, 3.17, .22);
  a.box(trim, army?1.7:1.9, .069, 3.24, 0, roof, .87);
  // Raised bonnet vents, grille and a steel push bar.
  a.box(base, 1.24, .085, .88, 0, 1.4, -1.78);
  for (let j = 0; j < 5; j++) a.box(black, .88, .04, .056, 0, 1.45, -1.59-j*.112);
  a.box(black, 1.66, .64, .19, 0, .962, -2.35);
  for (let j = -4; j <= 4; j++) a.box(steel, .044, .4, .08, .121*j, .993, -2.465);
  a.box(steel, 2.01, .19, .23, 0, .62, -2.485);
  a.box(black, 1.54, .073, .08, 0, 1.235, -2.53);
  a.box(black, 2.06, .16, .21, 0, .59, 2.478);
  a.box(base, 1.96, .7, .35, 0, .925, 2.33);
  for (const s of sides) {
    a.box(black, .073, .76, .073, s*.55, .954, -2.531);
    a.box(0xffedb5, .297, .167, .118, s*.78, 1.082, -2.48);
    a.box(amber, .215, .055, .103, s*.78, .956, -2.48);
    a.box(red, .164, .273, .075, s*.863, .989, 2.512);
    a.box(black, .17, .08, 2.04, s*1.024, .464, 0);
    for (const z of [-1.68, 1.68]) {
      a.box(base, .5, .102, 1.17, s*.905, 1.035, z);
      for (const k of sides) a.box(base, .476, .125, .536, s*.904, .832, z+k*.699, k*.932);
    }
    const lean = Math.atan2(.494, roof-1.38);
    const paneH = army ? .42 : .604;
    a.box(black, .81, paneH+.104, .055, s*.427, roof-.34, -.735-.34*Math.tan(lean), lean);
    a.box(glass, .728, paneH, .06, s*.427, roof-.34, -.75-.34*Math.tan(lean), lean);
    a.box(sky, .699, .032, .05, s*.427, roof-.277, -.786-.277*Math.tan(lean), lean);
    // Side vision blocks, compartment doors and upright grab handles.
    for (let i = 0; i < 3; i++) {
      const z = -.153+i*.918;
      a.box(i===2 ? trim : base, .12, .561, .879, s*.974, 1.191, z);
      a.box(steel, .069, .037, .182, s*1.041, 1.315, z+.26);
      const x = army ? .92 : .975, tilt = s*(army ? .25 : .075);
      a.box(black, .113, paneH, .795, s*x, roof-.354, z, 0, 0, tilt);
      a.box(glass, .125, paneH-.073, .688, s*x, roof-.354, z, 0, 0, tilt);
      a.box(sky, .138, .031, .66, s*(x-.009), roof-.313, z, 0, 0, tilt);
      if (army) a.box(dark, .137, .154, .867, s*.942, roof-.523, z, 0, 0, tilt);
    }
    a.box(black, .14, .275, .145, s*1.086, roof-.442, -.784);
    a.box(steel, .247, .031, .055, s*1.003, roof-.525, -.787);
    a.box(trim, .826, .99, .067, s*.436, 1.376, 2.485);
    const portY = roof-(army ? .165 : .316);
    a.box(black, .618, .194, .092, s*.436, portY, 2.467);
    a.box(glass, .551, .136, .026, s*.436, portY, 2.511);
    a.box(sky, .537, .021, .014, s*.436, portY+.039, 2.523);
    a.box(steel, .052, .26, .065, s*.122, 1.237, 2.54);
    if (army) {
      marking(a, s*1.041, 1.2, -.335);
      a.box(sand, .36, .34, 1.18, s*.589, roof+.2, 1.704);
      for (const z of [1.32, 2.033]) a.box(dark, .38, .36, .057, s*.591, roof+.2, z);
      a.box(black, .025, 1.035, .025, s*.678, roof+.534, .854, .141);
      a.box(forest, .035, .221, .681, s*1.045, .901, .34, -.243);
    } else {
      for (let i = 0; i < 12; i++) {
        a.box(i%2 ? 0x3268b6 : 0xe6ea61, .016, .137, .233, s*1.039, 1.104, -.571+i*.233);
      }
      a.box(white, .019, .042, 2.82, s*1.04, 1.21, .71);
      a.box(slate, .08, .096, 2.13, s*.711, roof+.057, 1.135);
      a.box(white, .409, .067, .084, s*.66, 1.054, 2.54);
    }
  }
  if (army) {
    a.tube(dark, .564, .18, 0, roof+.08, .049);
    a.tube(moss, .476, .148, 0, roof+.22, .049);
    a.box(forest, .592, .231, .197, 0, roof+.305, -.294, -.266);
    a.box(glass, .424, .088, .042, 0, roof+.323, -.421);
  } else {
    a.box(black, 1.37, .087, .245, 0, roof+.073, -.428);
  }
  const geo = a.geometry();
  if (!army) geo.scale(.9, 1, 1);
  return geo;
}

export function hull() {
  const a = parts();
  a.plate(dark, 1.85, .55, 5.48, 0, .665, 0, 2.3, 6.04);
  a.plate(forest, 3.05, .601, 6.396, 0, 1.199, 0, 2.71, 5.087, .4);
  a.box(moss, 2.672, .102, 4.938, 0, 1.48, .374);
  a.tube(dark, 1.17, .155, 0, 1.574, 0);
  for (const s of sides) {
    // The belt runs around seven road wheels. The wider hubs sit in front
    // of the track backing, behind the segmented side armour.
    a.box(black, .496, .903, 5.23, s*1.225, .524, 0);
    for (let i = -3; i <= 3; i++) {
      const z = i*.877, y = Math.abs(i) === 3 ? .526 : .474;
      a.tube(rubber, .422, .548, s*1.219, y, z, 0, 0, right);
      a.tube(i%2 ? forest : moss, .34, .057, s*1.487, y, z, 0, 0, right);
      a.tube(dark, .226, .048, s*1.511, y, z, 0, 0, right);
      a.tube(steel, .107, .052, s*1.524, y, z, 0, 0, right);
      a.box([forest, sand, moss, dark][(i+4)%4], .187, .496, .844, s*1.458, 1.004, z);
      a.box(steel, .077, .081, .254, s*1.521, 1.188, z);
    }
    a.box(dark, .534, .086, 5.926, s*1.235, 1.303, 0);
    a.box(black, .432, .207, .263, s*1.182, 1.181, -2.862);
    a.box(0xffefb5, .27, .137, .037, s*1.182, 1.181, -3.003);
    a.box(red, .226, .127, .095, s*1.039, 1.094, 3.097);
    a.box(steel, .105, .238, .183, s*.77, .943, -3.1);
    a.box(black, .832, .083, 1.013, s*.698, 1.565, 2.238);
    for (let j = 0; j < 8; j++) a.box(forest, .808, .058, .043, s*.698, 1.611, 1.81+j*.12);
  }
  return a.geometry();
}

export function tread() {
  const a = parts();
  for (const s of sides) {
    a.box(steel, .633, .057, .184, s*1.219, 0, 0);
    a.box(rubber, .47, .072, .129, s*1.219, 0, 0);
  }
  return a.geometry();
}

export function turret() {
  const a = parts();
  a.plate(forest, 2.483, .642, 3.239, 0, .332, .154, 1.795, 2.42, .259);
  a.box(moss, 1.797, .064, 2.414, 0, .674, .414);
  a.box(dark, 2.266, .543, .486, 0, .347, 1.691);
  a.tube(dark, .392, .152, -.438, .771, .413);
  a.tube(moss, .33, .064, -.438, .866, .413);
  a.tube(dark, .261, .071, .429, .739, .638);
  a.box(forest, .345, .235, .363, .427, .824, -.336);
  a.box(black, .29, .146, .045, .427, .841, -.539);
  a.box(sky, .24, .081, .048, .427, .847, -.543);
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      a.box([moss, dark, forest, moss][i], .223, .522, .562, s*1.071, .344, -.863+i*.59, 0, 0, s*.414);
    }
    marking(a, s*1.225, .294, .263);
    a.box(sand, .596, .293, .705, s*.679, .492, 1.785);
    a.box(black, .067, .31, .737, s*.679, .496, 1.785);
    a.tube(black, .016, 1.156, s*.682, 1.223, 1.238, .122);
    for (let i = 0; i < 3; i++) {
      a.tube(dark, .082, .318, s*(.753+.157*i), .418, -1.145, -.799, -s*.282);
    }
  }
  return a.geometry();
}

export const BARREL = 3.91;
export function gun() {
  const a = parts();
  a.box(forest, .813, .473, .622, 0, 0, -.177);
  a.tube(dark, .216, .664, 0, 0, -.516, right);
  a.tube(moss, .124, BARREL-.85, 0, 0, -(BARREL+.75)/2, right);
  a.tube(forest, .161, .72, 0, 0, -2.002, right);
  for (const z of [-.868, -1.705, -2.326, -3.371]) a.tube(dark, .166, .078, 0, 0, z, right);
  a.tube(steel, .154, .36, 0, 0, -BARREL+.191, right);
  a.tube(black, .098, .017, 0, 0, -BARREL+.008, right);
  return a.geometry();
}
