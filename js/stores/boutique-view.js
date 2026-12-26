import { MathUtils as M, Vector3, Vector4 } from 'three';
import { threshold } from './boutique-door.js';

// The city has solid, batched facades. Draw the shop through just the open
// rectangle, using the same eye and projection as the city. During the
// crossing the eye is normal to the door, so its edges are screen-aligned.
export function boutiqueView(camera, path, renderer) {
  const { door } = path;
  const from = camera.position.clone(), rotation = camera.quaternion.clone();
  const { near, fov } = camera;
  const aim = new Vector3(), oldScissor = new Vector4();
  const style = renderer.domElement.style;
  const { zIndex, clipPath } = style;
  let focus = 0, depth = Infinity, full = false, raised = false;
  function lower() {
    if (!raised) return;
    style.clipPath = clipPath;
    style.zIndex = zIndex;
    raised = false;
  }
  return {
    get full() { return full; },
    move(dt, s, sidebar) {
      const w = window.innerWidth, h = window.innerHeight;
      const portrait = w < 690 && w < h;
      focus += (Number(s.fitting) - focus) * (1 - Math.exp(-7 * dt));
      const k = focus, a = path.blend;
      const crossing = s.phase === 'approach' || s.phase === 'return';
      const z = crossing ? path.stand : s.z;
      const inside = M.smoothstep(path.landing - z, 0, 1.65);
      const side = M.smoothstep(Math.abs(s.x), 1.25, 3.8);
      const x = crossing ? 0 : s.x * (1 - k);
      const aisle = s.phase === 'walk' || s.fitting ? 1 :
        s.phase === 'line' ? 1 - M.smoothstep(s.lineUp, 0, 1) : 0;
      const distance = M.lerp(2.94, 3.35, inside);
      const eyeZ = M.lerp(M.lerp(z + distance, Math.min(6.39, z + distance), aisle), -.58, k);
      const high = M.smoothstep(s.z, 3.65, 5.94) *
        (s.phase === 'line' ? 1 - M.smoothstep(s.lineUp, 0, .54) : aisle);
      const y = Math.min(3.21, 1.36 + .66 * inside + side * .92 + high * 1.38 - .88 * k);
      path.point(camera.position, x * (.68 + .21 * side), y, eyeZ);
      path.point(aim, M.lerp(x * (.73 + .14 * side), -.47, k),
        M.lerp(1.36 - .16 * inside - .38 * high, .95, k), M.lerp(z - 1.13 * (1 - high), -4.16, k));
      camera.lookAt(aim);
      camera.position.lerp(from, 1 - a);
      camera.quaternion.slerp(rotation, 1 - a);
      camera.near = M.lerp(near, .04, a);
      camera.fov = M.lerp(fov, M.lerp(60 - 4 * inside, portrait ? 60 : 37, k), a);
      if (k > .001) camera.setViewOffset(w, h, portrait ? 0 : k * sidebar / 2, portrait ? k * sidebar / 2 : 0, w, h);
      else camera.clearViewOffset();
      depth = eyeZ - threshold;
      full = depth <= 0 && path.open === 1;
    },
    draw(gpu, render) {
      if (!path.open) return lower();
      const scale = full ? 1 : .5 / (depth * Math.tan(camera.fov * Math.PI / 360));
      const x = full ? 0 : Math.max(0, .5 - scale * door.width * path.open / camera.aspect);
      const b = full ? 0 : Math.max(0, .5 - scale * 1.36);
      const t = full ? 0 : Math.max(0, .5 - scale * (door.height - 1.36));
      const { width, height } = renderer.domElement;
      const ratio = renderer.getPixelRatio(), w = width / ratio, h = height / ratio;
      const enabled = renderer.getScissorTest();
      renderer.getScissor(oldScissor);
      try {
        renderer.setScissor(x * w, b * h, (1 - 2 * x) * w, (1 - b - t) * h);
        renderer.setScissorTest(!full);
        render();
      } finally {
        renderer.setScissor(oldScissor);
        renderer.setScissorTest(enabled);
      }
      // WebGPU presents the street on its own canvas above the input surface.
      // Composite the existing fitting pass without moving either canvas.
      if (gpu) {
        raised = true;
        style.zIndex = '1';
        style.clipPath = full ? 'none' : `inset(${t*100}% ${x*100}% ${b*100}%)`;
      } else lower();
    },
    dispose() {
      lower();
      camera.position.copy(from);
      camera.quaternion.copy(rotation);
      camera.near = near;
      camera.fov = fov;
      camera.clearViewOffset();
    },
  };
}
