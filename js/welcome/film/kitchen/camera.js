import { clamp, ease, mix } from './studio.js';

// The room faces local -Z. Looking back in, a move towards screen right
// has decreasing X. The other end of the rail is flights/window.js.
const EXIT = 6.8, PEEL = .72;
const yaw = Math.atan2(2.57, 2.28);
const radius = Math.hypot(2.57, 2.28);

export function frame(t, reduced, narrow, unit, pane, table) {
  const hob = unit.span / 2 - 1.165;
  const { x, z } = pane;
  if (reduced) {
    return {
      eye: [x, 1.84, z - .84], target: [table.x - .44, 1.07, -1.53],
      fov: 23 + narrow * 20, interior: false, far: 14,
    };
  }

  // Brake into the spoon lift, then let her gaze lead the move across
  // the table. The two children enter that space at different times.
  const approach = (1 - clamp(t / 1.96)) ** 2;
  const ladle = ease(t, .14, 1.27);
  const call = ease(t, 1.33, 2.07);
  const boy = ease(t, 2.77, 3.93);
  const girl = ease(t, 4.37, 5.85);
  const drift = ease(t, .74, EXIT - PEEL);
  const eye = [x + .42 * approach - .115 * drift,
    1.98 - .04 * approach - .4 * drift,
    mix(z - .69, -5.4, drift) - 2.19 * approach];
  const target = [
    mix(mix(x, hob - .035 + .097 * call, ladle), table.x - .74 + .44 * girl, boy),
    1.623 - .39 * ladle + .152 * call - .183 * boy - .232 * girl,
    mix(-.74 - .29 * call, table.z + .705 - .431 * girl, boy),
  ];
  // lens.js applies the viewport-wide correction. Allow extra width on
  // portrait screens as the two children separate in the foreground.
  let fov = mix(44, 11.8 + narrow * 4.7, ladle) + 1.46 * call;
  fov = mix(fov, 22.3 + narrow * (17.2 - 6.7 * girl), boy);

  // Match the position, velocity and pan of the first Hermite key of
  // the 4.8 s street flight. Aim stays inside the flat for room lighting.
  const u = clamp((t - EXIT + PEEL) / PEEL);
  if (u > 0) {
    const k = u * u * (3 - 2 * u), slope = PEEL * u * u * (u - 1);
    const angle = mix(Math.atan2(eye[0] - target[0], target[2] - eye[2]), yaw, k) + slope * 5.7 / 4.8;
    const distance = mix(Math.hypot(target[0] - eye[0], target[2] - eye[2]), radius, k);
    eye[0] = mix(eye[0], .97, k) - 2 * slope;
    // Let the pan clear the jamb before arcing away from the façade.
    // The fifth power reaches 1.25 m/s outwards at the cut.
    eye[2] -= .18 * u ** 5;
    target[0] = eye[0] - Math.sin(angle) * distance;
    target[1] = mix(target[1], 1.1, k);
    target[2] = eye[2] + Math.cos(angle) * distance;
    fov = mix(fov, 43, k);
  }
  return { eye, target, fov, interior: false, far: 14 };
}
