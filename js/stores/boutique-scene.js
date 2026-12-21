import * as T from 'three';
import { avatars } from '../characters/avatars.js';
import { makeHuman } from '../characters/human.js';
import { decorate } from './boutique-decor.js';
import { lettering, paint } from './boutique-sign.js';
import { boutiqueAudio } from './boutique-audio.js';
import { curtainZ } from './fitting-walk.js';

function slidingDoors(root, name) {
  const rail = new T.MeshStandardMaterial({ color: 0x393834 });
  const pane = new T.MeshBasicMaterial({ color: 0xa5ccdf, transparent: true, opacity: 0.18, depthWrite: false });
  const decal = new T.MeshBasicMaterial({ map: lettering(name, '#fdfaf7', '#393834') });
  const leaves = [];
  const doorway = new T.Group();
  root.add(doorway);
  for (const side of [-1, 1]) {
    const wall = new T.Mesh(new T.BoxGeometry(4.23, 3.8, 0.115), rail);
    wall.position.set(3.55 * side, 1.9, 6.53);
    doorway.add(wall);
  }
  const header = new T.Mesh(new T.BoxGeometry(3, 1, 0.115), rail);
  header.position.set(0, 3.32, 6.53);
  doorway.add(header);
  const porch = new T.Mesh(new T.BoxGeometry(11, 0.06, 4), new T.MeshStandardMaterial({ color: 0x857867 }));
  porch.position.set(0, -0.025, 8.65);
  doorway.add(porch);
  for (const side of [-1, 1]) {
    const leaf = new T.Group();
    leaf.position.set(side * 0.72, 1.42, 6.65);
    const face = new T.Mesh(new T.PlaneGeometry(1.44, 2.84), pane);
    const logo = new T.Mesh(new T.PlaneGeometry(1.39, 0.24), decal);
    logo.position.z = 0.01;
    leaf.add(face, logo);
    for (const x of [-0.7, 0.7]) {
      const bar = new T.Mesh(new T.BoxGeometry(0.046, 2.84, 0.069), rail);
      bar.position.x = x;
      leaf.add(bar);
    }
    const sill = new T.Mesh(new T.BoxGeometry(1.43, 0.097, 0.069), rail);
    sill.position.y = -1.36;
    leaf.add(sill);
    root.add(leaf);
    leaves.push(leaf);
  }
  return (s) => {
    const active = s.phase === 'enter' || s.phase === 'exit';
    doorway.visible = active;
    const open = T.MathUtils.smoothstep(s.z, s.phase === 'exit' ? 5.4 : 7.04, s.phase === 'exit' ? 6.39 : 7.94);
    for (const [i, leaf] of leaves.entries()) {
      leaf.visible = active;
      leaf.position.x = (i === 0 ? -1 : 1) * (0.72 + 1.414 * (s.phase === 'exit' ? open : 1 - open));
    }
  };
}

function curtain(root, cx, color) {
  // The fabric gathers on the left. Folds deepen as the rings slide together.
  const map = paint(256, 512, (g, w, h) => {
    g.fillStyle = '#fffbf6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5e382c20';
    for (let i = 0; i < w; i += 3) g.fillRect(i, 0, 1, h);
    for (let i = 0; i < h; i += 4) g.fillRect(0, i, w, 1);
    g.fillStyle = '#41170c61';
    for (const y of [2, 17, 19, h - 9, h - 7]) g.fillRect(0, y, w, 1);
  });
  const geo = new T.PlaneGeometry(1, 1, 132, 22);
  const cloth = new T.Mesh(geo, new T.MeshStandardMaterial({ color, map, side: T.DoubleSide }));
  cloth.position.set(cx, 0, curtainZ);
  cloth.castShadow = cloth.receiveShadow = true;
  root.add(cloth);
  const rings = new T.InstancedMesh(
    new T.TorusGeometry(0.045, 0.009, 6, 16),
    new T.MeshStandardMaterial({ color: 0xc09554 }),
    12,
  );
  root.add(rings);
  const m = new T.Matrix4().makeRotationY(Math.PI / 2);
  let prev;
  return (open) => {
    if (prev === open) return;
    prev = open;
    const width = 1.674 - 1.355 * open;
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i),
        f = u * 22 * Math.PI;
      const x = -0.837 + u * width + v * v * (0.013 * Math.sin(5 * u) - 0.062 * open * u);
      const y = 2.515 - 2.46 * v - 0.028 * Math.sin(f / 2) ** 2 + 0.013 * v * Math.sin(f * 1.5);
      const z =
        (0.048 + 0.025 * open + 0.027 * v) * Math.cos(f + 0.39 * Math.sin(7 * u) * v) +
        v * 0.014 * Math.sin(3 * f) +
        0.025 * Math.sin(u * 19) * v;
      position.setXYZ(i, x, y, z);
    }
    position.needsUpdate = true;
    geo.computeVertexNormals();
    for (let i = 0; i < 12; i++)
      rings.setMatrixAt(i, m.setPosition(cx - 0.837 + (i * width) / 11, 2.553, curtainZ));
    rings.instanceMatrix.needsUpdate = true;
  };
}

// A small off-axis camera, clipped exactly to the rectangle of glass. Its
// projection runs from the reflected eye to the four corners of the mirror.
function mirror(root) {
  const w = 1.25,
    h = 2.37,
    angle = 0.668;
  const frame = new T.Group();
  frame.position.set(-1.655, 1.31, -5.015);
  frame.rotation.y = angle;
  root.add(frame);
  function border(dw, depth, mat) {
    const backing = new T.Mesh(new T.BoxGeometry(w + dw, h + dw, 0.055), mat);
    backing.position.z = depth;
    frame.add(backing);
  }
  border(0.138, -0.09, new T.MeshStandardMaterial({ color: 0x634733 }));
  border(0.068, -0.054, new T.MeshBasicMaterial({ color: 0xffe6ba, toneMapped: false }));
  const target = new T.WebGLRenderTarget(384, 704);
  target.texture.repeat.x = -1;
  target.texture.offset.x = 1;
  const glass = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: target.texture, color: 0xe9f1fb }),
  );
  frame.add(glass);
  const eye = new T.Vector3(),
    cam = new T.PerspectiveCamera();
  cam.rotation.y = angle + Math.PI;
  return {
    render(renderer, scene, camera) {
      frame.worldToLocal(eye.copy(camera.position));
      if (eye.z < 0.1) return;
      const { x, y, z } = eye;
      eye.z = -z;
      cam.position.copy(frame.localToWorld(eye));
      cam.projectionMatrix.makePerspective(x - w / 2, x + w / 2, h / 2 - y, -h / 2 - y, z, 35);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const last = renderer.getRenderTarget();
      glass.visible = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, cam);
      } finally {
        renderer.setRenderTarget(last);
        glass.visible = true;
      }
    },
    dispose() {
      target.dispose();
    },
  };
}

export function boutiqueScene(renderer, player, name) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.04, 45);
  scene.background = new T.Color(0xf5ebdf);
  scene.add(new T.HemisphereLight(0xfffaf4, 0xeccbb7, 1.27));
  const key = new T.DirectionalLight(0xffedd7, 1.49);
  key.position.set(1.9, 6.6, 3.8);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 9, bottom: -9, near: 0.1, far: 23 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.021;
  const fill = new T.DirectionalLight(0xf1f6ff, 0.7);
  fill.position.set(-4, 3, -2);
  scene.add(key, fill);
  for (const [x, z] of [
    [0, -3.18],
    [-2.8, 2.3],
    [2.8, 1.6],
    [3.6, -4.55],
  ]) {
    const lamp = new T.PointLight(0xffefd7, 12, 5.75, 2);
    lamp.position.set(x, 3.1, z);
    scene.add(lamp);
  }
  const { root, actorShadow, velvet } = decorate(scene, name);
  const slide = slidingDoors(root, name);
  const drawCurtain = curtain(root, 0, velvet);
  curtain(root, -3.94, velvet)(0);
  const glass = mirror(root);
  const av = player._cit.avatar,
    head = player._cit.headAvatar;
  const clerk = avatars().find((a) => a !== av && a.kind === 'adult' && a.sex === 'f');
  function human(av, head, worn, x, z, yaw, cut) {
    const actor = makeHuman(av, { height: av.height, indoors: true, worn, cut }, { near: true, seed: 0.37, head });
    actor.group.position.set(x, 0.023, z);
    actor.group.rotation.y = yaw;
    actor.group.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    scene.add(actor.group);
    return actor;
  }
  const staff = clerk && human(clerk, null, 0, 3.28, -4.55, Math.PI * 0.82);
  const sound = boutiqueAudio(player);
  let actor,
    focus = 0,
    frame = 0;
  return {
    render(dt, s, sidebar, turn) {
      if (!actor || actor.worn !== s.shown) {
        actor?.dispose();
        actor = human(av, head, s.shown, s.x, s.z, s.yaw, player._cit.cut);
      }
      actor.group.position.set(s.x, 0.023, s.z);
      actor.group.rotation.y = s.yaw + turn;
      actor.walk(s.stride, Math.min(1, s.speed / 1.5), 0, s.speed);
      actorShadow.position.set(s.x, 0.026, s.z);
      drawCurtain(s.open);
      slide(s);
      sound(s);
      const width = window.innerWidth,
        height = window.innerHeight;
      const portrait = width < 690 && width < height;
      const k = (focus += (Number(s.fitting) - focus) * (1 - Math.exp(-7 * dt)));
      const aspect = width / height;
      camera.aspect = aspect;
      camera.fov = T.MathUtils.lerp(56, portrait ? 60 : 37, k);
      const side = T.MathUtils.smoothstep(Math.abs(s.x), 1.25, 3.8);
      camera.position.set(
        s.x * (0.68 + 0.21 * side) * (1 - k),
        2.02 + side * 0.92 - 0.88 * k,
        T.MathUtils.lerp(s.z + 3.35, -0.58, k),
      );
      camera.lookAt(
        T.MathUtils.lerp(s.x * (0.73 + 0.14 * side), -0.47, k),
        T.MathUtils.lerp(1.2, 0.95, k),
        T.MathUtils.lerp(s.z - 1.13, -4.16, k),
      );
      camera.setViewOffset(
        width,
        height,
        portrait ? 0 : k * sidebar * 0.5,
        portrait ? k * sidebar * 0.5 : 0,
        width,
        height,
      );
      const exposure = renderer.toneMappingExposure,
        shadow = renderer.shadowMap;
      const update = shadow.needsUpdate;
      try {
        renderer.toneMappingExposure = 0.92;
        shadow.needsUpdate = true;
        if (s.fitting || s.z < -0.5 || frame++ % 4 === 0) glass.render(renderer, scene, camera);
        renderer.render(scene, camera);
      } finally {
        renderer.toneMappingExposure = exposure;
        shadow.needsUpdate = update;
      }
    },
    dispose() {
      actor?.dispose();
      staff?.dispose();
      glass.dispose();
      key.shadow.dispose();
      const resources = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        if (o.isInstancedMesh) resources.add(o);
        resources.add(o.geometry);
        resources.add(o.material);
        if (o.material.map) resources.add(o.material.map);
      });
      resources.forEach((v) => v.dispose());
      scene.clear();
    },
  };
}
