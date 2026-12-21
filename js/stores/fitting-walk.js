// Metres, facing down the central aisle. Fixtures share these footprints with
// the renderer. The fitting area is private, the street position never changes.
export const fixtures = [
  { x: -2.7, z: 3.1, w: 1.55, d: 2.4, type: 'table' },
  { x: 2.7, z: 3.1, w: 1.55, d: 2.4, type: 'rail' },
  { x: -2.7, z: -0.65, w: 1.55, d: 2.4, type: 'rail' },
  { x: 2.7, z: -0.65, w: 1.55, d: 2.4, type: 'table' },
  { x: 3.65, z: -4.2, w: 2.6, d: 2.45, type: 'cash' },
  { x: -3.8, z: -4.5, w: 2.3, d: 1.8, type: 'seat' },
];
const stand = -4,
  behind = -6.13;
export const curtainZ = -5.35;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ramp = (t, a, b) => smooth((t - a) / (b - a));
const approach = (a, b, step) => a + Math.max(-step, Math.min(step, b - a));
export function aisleClear(x, z) {
  return (
    Math.abs(x) <= 4.47 &&
    z >= -4.39 &&
    z <= 5.94 &&
    (z <= 5.12 || Math.abs(x) < 0.79) &&
    !(z < -4.25 && x < -0.92) &&
    !fixtures.some((f) => Math.abs(x - f.x) < f.w / 2 + 0.31 && Math.abs(z - f.z) < f.d / 2 + 0.31)
  );
}

// Non-interruptible while crossing the threshold. On cancellation the
// uncommitted outfit is returned behind the curtain before walking resumes.
export function fittingWalk(worn, shop) {
  let target = worn,
    t = 0,
    route = [],
    startYaw = 0,
    leaving = false;
  const s = {
    shop,
    x: 0,
    z: 8.06,
    yaw: 0,
    open: 0,
    shown: worn,
    phase: 'enter',
    speed: 0,
    stride: 0,
    get atBooth() {
      return s.phase === 'walk' && Math.hypot(s.x, s.z - stand) < 1.33;
    },
    get atExit() {
      return s.phase === 'walk' && s.z > 5.28 && Math.abs(s.x) < 1.38;
    },
    get fitting() {
      return s.phase === 'align' || s.phase === 'pose' || s.phase === 'change';
    },
    get walking() {
      return route.length > 0;
    },
    guide(exit = false) {
      if (s.phase !== 'walk') return;
      route = [];
      // Get from the outer lane to the nearest cross aisle first.
      let gap = s.z;
      if (Math.abs(s.x) > 3.78 && !aisleClear(2.7, s.z)) {
        gap = s.z > 3 ? 4.95 : s.z < -0.75 ? -2.4 : 1.13;
        route.push([s.x, gap]);
      }
      if (s.x) route.push([0, gap]);
      if (exit) route.push([0, 5.87]);
      else route.push([0, stand]);
    },
    use() {
      if (s.atBooth) {
        route = [];
        s.phase = 'align';
      } else if (s.atExit) {
        route = [];
        s.phase = 'exit';
      }
    },
    tryOn(bits) {
      if (s.phase !== 'pose' || leaving || bits === s.shown) return false;
      startYaw = s.yaw;
      target = bits;
      t = 0;
      s.phase = 'change';
      return true;
    },
    cancel(bits) {
      if (!s.fitting) return;
      if (s.phase === 'pose' && bits !== s.shown) s.tryOn(bits);
      leaving = true;
      if (s.phase === 'change') target = bits;
      else finish();
    },
    step(dt, dx = 0, dz = 0) {
      const x = s.x,
        z = s.z;
      const go = (a, b, v) => {
        const d = Math.hypot(a - x, b - z);
        const k = d ? Math.min(1, (dt * v) / d) : 1;
        s.x += (a - x) * k;
        s.z += (b - z) * k;
        return k === 1;
      };
      if (s.phase === 'enter') {
        if (go(0, 4.96, 1.9)) s.phase = 'walk';
      } else if (s.phase === 'walk') {
        if (dx || dz) {
          route = [];
          const k = (2.32 * dt) / Math.hypot(dx, dz);
          if (aisleClear(x + k * dx, z)) s.x += k * dx;
          if (aisleClear(s.x, z + k * dz)) s.z += k * dz;
        } else if (route.length && go(...route[0], 2.32)) route.shift();
      } else if (s.phase === 'exit') {
        if (go(0, 7.65, 2.1)) s.phase = 'outside';
      } else if (s.phase === 'align') {
        if (go(0, stand, 1.8)) s.phase = 'pose';
      } else if (s.phase === 'change') {
        t += dt;
        const enter = ramp(t, 0.29, 1.63),
          emerge = ramp(t, 2.35, 3.69);
        s.z = stand + (behind - stand) * (enter - emerge);
        s.open = ramp(t, 0.39, 0.91) - ramp(t, 1.32, 1.7) + ramp(t, 2.18, 2.67) - ramp(t, 3.24, 3.81);
        s.yaw = startYaw * (1 - ramp(t, 0, 0.37)) + Math.PI * ramp(t, 1.64, 2.26);
        if (t >= 1.71 && t <= 2.17) s.shown = target;
        if (t >= 3.82) {
          s.phase = 'pose';
          if (leaving) {
            if (s.shown === target) finish();
            else {
              leaving = false;
              s.tryOn(target);
              leaving = true;
            }
          }
        }
      }
      const d = Math.hypot(s.x - x, s.z - z);
      s.speed = dt ? d / dt : 0;
      s.stride += 1.6 * d;
      if (s.phase !== 'change' && (d > 0 || s.phase === 'pose')) {
        const to = s.phase === 'pose' ? Math.PI : Math.atan2(x - s.x, z - s.z);
        const angle = Math.atan2(Math.sin(to - s.yaw), Math.cos(to - s.yaw));
        s.yaw += approach(0, angle, dt * 11);
        s.yaw = Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw));
      }
    },
  };
  function finish() {
    s.phase = 'walk';
    leaving = false;
    route = [];
  }
  return s;
}
