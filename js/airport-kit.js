// Local coordinates keep the glazing, joints and lettering stable 100 km
// from the origin. One instanced draw per surface type, one atlas for signs.
import * as T from 'three';
import { stationKit, plate } from './stationkit.js';

export function airportKit(parent, name) {
  const group = new T.Group(),
    signs = new T.Group();
  group.name = name;
  parent.add(group);
  group.add(signs);
  const atlas = stationKit(signs),
    batches = new Map(),
    pose = new T.Object3D();
  const night = { value: 0 };
  const emit = (key, x, y, z, w, h, d, colour, rot) => {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(0, 0, 0);
    if (rot?.isQuaternion) pose.quaternion.copy(rot);
    else if (rot) pose.rotation.set(...rot);
    pose.updateMatrix();
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push([pose.matrix.clone(), colour]);
  };
  const box = (...args) => emit('metal', ...args);
  const glass = (...args) => emit('glass', ...args);
  const light = (...args) => emit('led', ...args);
  const post = (x, y, z, w, h, col) => emit('round', x, y, z, w, h, w, col);
  const beam = (a, b, r, col, d = r) => {
    const dir = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const length = dir.length();
    // Keep the broad face horizontal even when a painted stripe slopes down.
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(0, Math.atan2(-dir.z, dir.x), Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), 'YXZ')
    );
    box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, length, r, d, col, q);
  };
  function sign(x, y, z, w, h, label, bg = '#132b48', ink = '#ffffff', yaw = 0, px = 768) {
    const lines = Array.isArray(label) ? label : [label];
    atlas.sign(x, y, z, w, h, yaw, px, plate(lines, bg, ink), [lines.join('|'), bg, ink, w, h].join('/'));
  }
  // Slim stiles, a continuous sill, horizontal transoms and tinted panes.
  function windowRun(a, b, z, low, high, pitch = 2.4) {
    const h = high - low,
      y = (high + low) / 2,
      n = Math.ceil((b - a) / pitch);
    glass((a + b) / 2, y, z, b - a, h, 0.045, 0x467c91);
    for (let i = 0; i <= n; i++) box(a + ((b - a) * i) / n, y, z, 0.096, h, 0.21, 0x273c48);
    for (let i = 0; i <= Math.ceil(h / 3.5); i++)
      box((a + b) / 2, low + (h * i) / Math.ceil(h / 3.5), z, b - a, 0.095, 0.2, 0x314955);
  }
  // Soft contact darkening is drawn into the same local tile map as the
  // floor. No point lights or overlapping transparent quads under seats.
  function floor(x, z, w, d, shade, colour = '#c4c5bf', pitch = 0.8) {
    const canvas = document.createElement('canvas');
    const scale = Math.min(20, 2048 / Math.max(w, d));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(d * scale);
    const c = canvas.getContext('2d');
    c.scale(canvas.width / w, canvas.height / d);
    c.fillStyle = colour;
    c.fillRect(0, 0, w, d);
    for (let i = 0; i < w / pitch; i++)
      for (let j = 0; j < d / pitch; j++) {
        c.fillStyle = 'rgba(27,42,55,' + 0.015 * ((i * 13 + j * 23 + i * j) % 5) + ')';
        c.fillRect(i * pitch, j * pitch, pitch, pitch);
      }
    c.fillStyle = 'rgba(32,40,47,.34)';
    for (let i = 0; i < w; i += pitch) c.fillRect(i, 0, 0.033, d);
    for (let i = 0; i < d; i += pitch) c.fillRect(0, i, w, 0.033);
    c.translate(w / 2 - x, d / 2 - z);
    shade(c, (u, v, sw, sd) => {
      c.save();
      c.translate(u, v);
      c.scale(sw, sd);
      const grad = c.createRadialGradient(0, 0, 0.1, 0, 0, 1);
      grad.addColorStop(0, 'rgba(8,16,26,.63)');
      grad.addColorStop(1, 'rgba(8,16,26,0)');
      c.fillStyle = grad;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    });
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new T.MeshPhongMaterial({
      map,
      emissiveMap: map,
      emissive: 0x74746e,
      shininess: 30,
      specular: 0x36434c,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  function finish() {
    atlas.finish();
    for (const [key, items] of batches) {
      const geo = key === 'round' ? new T.CylinderGeometry(0.5, 0.5, 1, 12) : new T.BoxGeometry();
      const mesh = new T.InstancedMesh(geo, surface(key, night), items.length);
      items.forEach(([m, hex], i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, new T.Color(hex));
      });
      mesh.receiveShadow = mesh.castShadow = key === 'metal' || key === 'round';
      group.add(mesh);
    }
    batches.clear();
  }
  function dispose() {
    atlas.dispose();
    group.traverse((m) => {
      if (!m.isMesh) return;
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
      m.dispose?.();
    });
    group.removeFromParent();
  }
  function update(k) {
    night.value = k;
    atlas.night(k);
  }
  return { group, box, post, beam, glass, light, windowRun, sign, atlas, floor, finish, dispose, update };
}

function surface(key, night) {
  if (key === 'led') return new T.MeshBasicMaterial({ color: new T.Color(2.5, 2.4, 2.2) });
  const glass = key === 'glass';
  const mat = new T.MeshPhongMaterial(
    glass
      ? { transparent: true, depthWrite: false, shininess: 75, specular: 0x84a6b0 }
      : { shininess: 18, specular: 0x25292d }
  );
  mat.customProgramCacheKey = () => 'airport-' + key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader =
      'uniform float uNight;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        (glass
          ? `
      vec3 viewDir = normalize(vViewPosition);
      vec3 reflected = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
      float grazing = pow(1.0 - abs(dot(normal, viewDir)), 3.0);
      float sky = smoothstep(-.15,.42,reflected.y);
      vec3 tint = mix(vec3(.015,.056,.073),vec3(.39,.61,.72),sky);
      outgoingLight = outgoingLight*.42 + tint * (1.-.94*uNight);
      diffuseColor.a = .31 + .47*grazing + .16*sky;
    `
          : `
      outgoingLight += diffuseColor.rgb * vec3(1.,.89,.73) * (.075 + .115*uNight);
    `) + '\n#include <opaque_fragment>'
      );
  };
  return mat;
}
