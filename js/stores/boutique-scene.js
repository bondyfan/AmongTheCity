import * as T from 'three';
import { avatars } from '../characters/avatars.js';
import { makeHuman } from '../characters/human.js';
import { decorate } from './boutique-decor.js';
import { paint } from './boutique-sign.js';
import { boutiqueAudio } from './boutique-audio.js';
import { curtainZ } from './fitting-walk.js';
import { boutiqueView } from './boutique-view.js';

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

  return {
    render(renderer, scene, camera) {
      frame.worldToLocal(eye.copy(camera.position));
      frame.getWorldQuaternion(cam.quaternion);
      cam.rotateY(Math.PI);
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

// A room in city coordinates. Only the doorway pass sees this subtree, so
// light from the shop never bleeds into the street or the flat above.
export function boutiqueScene(renderer, player, name, city, camera, path) {
  const view = boutiqueView(camera, path, renderer);
  const scene = new T.Group();
  scene.name = 'Prodejna · ' + name;
  scene.visible = false;
  path.point(scene.position, 0, 0, 0);
  scene.rotation.y = path.door.yaw;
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
  scene.add(key, fill, key.target, fill.target);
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
  const sound = boutiqueAudio();
  // Keep the real walker on both sides of the opening. The identity
  // transform also lets reskin replace its mesh after a confirmed purchase.
  const pass = new T.Group(), parent = player.mesh.parent ?? city;
  city.add(pass);
  pass.add(scene, player.mesh);
  let actor, frame = 0;
  return {
    get full() { return view.full; },
    move(dt, s, sidebar, turn) {
      view.move(dt, s, sidebar);
      sound(s);
      if (!path.open) return;
      if (s.fitting && (!actor || actor.worn !== s.shown)) {
        actor?.dispose();
        actor = human(av, head, s.shown, s.x, s.z, s.yaw, player._cit.cut);
      }
      if (actor) actor.group.visible = s.fitting;
      if (s.fitting) {
        actor.group.position.set(s.x, 0, s.z);
        actor.group.rotation.y = s.yaw + turn;
        actor.walk(s.stride, Math.min(1, s.speed / 1.5), 0, s.speed);
      }
      actorShadow.position.set(s.x, 0.026, s.z);
      drawCurtain(s.open);
    },
    render(s, gpu) {
      const exposure = renderer.toneMappingExposure, shadow = renderer.shadowMap;
      const update = shadow.needsUpdate, visible = player.mesh.visible;
      try {
        scene.visible = true;
        if (s.fitting) player.mesh.visible = false;
        renderer.toneMappingExposure = 0.92;
        shadow.needsUpdate = true;
        if (path.open && (s.fitting || s.z < -0.5 || frame++ % 4 === 0)) glass.render(renderer, pass, camera);
        view.draw(gpu, () => renderer.render(pass, camera));
      } finally {
        player.mesh.visible = visible;
        scene.visible = false;
        renderer.toneMappingExposure = exposure;
        shadow.needsUpdate = update;
      }
    },
    dispose() {
      view.dispose();
      if (player.mesh.parent === pass) parent.add(player.mesh);
      pass.removeFromParent();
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
