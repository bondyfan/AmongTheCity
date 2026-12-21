import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Vector3 } = await import('three');
const { createLayer } = await import('../js/brozanska-ultra/gardens.js');
const { GardenContacts } = await import('../js/brozanska-ultra/contacts.js');
const { worldPoint, streetPoint } = await import('../js/brozanska-ultra/gardens/geometry.js');
const { edge } = await import('../js/brozanska-ultra/gardens/frontage.js');

// Entrance centre, outward normal and datum from the three local plans.
const doors = [
  [141563488, 1599.45, -3768, -0.1988467862, 0.9800305891, 221.469362],
  [141563563, 1602.45, -3750.1, 0.2854765866, -0.9583856836, 221.345536],
  [141567566, 1568.3, -3776.65, -0.1898183826, 0.9818192204, 221.052398],
];

function scene(t) {
  const models = new Map(
    doors.map(([id, x, z, nx, nz, y0]) => [
      id,
      {
        shelled: true,
        plan: { id, y0, entrance: { x, z, nx, nz, w: 2 }, floors: [{ y: y0 + 0.3 }] },
      },
    ]),
  );
  const world = {
    interiors: { models },
    terrain: {
      ready: () => true,
      heightAt: (x, z) => 221.72 - 0.0098 * streetPoint(x, z).x,
    },
    heightAt: (x, z) => 222.07 - 0.0098 * streetPoint(x, z).x,
  };
  const ctx = {
    world,
    group: new Group(),
    contacts: new GardenContacts(),
    settings: { preset: 'ultra' },
    weight: 1,
    camera: { position: new Vector3(1610, 223, -3764) },
    climate: { bare: false, autumn: 0, rain: 0 },
    sky: { time: 2, nightK: 0 },
    dt: 1 / 60,
    grass: {
      localPaving: (x) => x < 0,
      setLocalPaving(fn) {
        this.localPaving = fn;
      },
    },
  };
  const layer = createLayer(ctx);
  t.after(() => layer.dispose());
  function tick(n = 1) {
    for (let i = 0; i < n; i++) layer.update(ctx);
    ctx.group.updateMatrixWorld(true);
  }
  function collides(s, d, r = 0.38) {
    const [x, , z] = worldPoint({ x: s, z: d });
    return ctx.contacts.collide({ x, z }, r, { yLo: 221.52, yHi: 223.7 });
  }
  return { ctx, models, layer, tick, collides };
}

test('Brozanská follows each door normal across the walk, stock step and inner sill', (t) => {
  const { ctx, tick } = scene(t);
  tick(4);
  for (const [, x, z, nx, nz, y] of doors) {
    let last,
      length = 0;
    for (let s = -0.57; s < 8; s += 0.025) {
      const px = x + s * nx,
        pz = z + s * nz;
      const p = streetPoint(px, pz);
      if (Math.abs(p.z) < Math.abs(edge(p.x, Math.sign(p.z))) + 0.02) break;
      const floor = ctx.contacts.floor(px, pz, 223);
      assert.ok(Number.isFinite(floor), 'gap at ' + s);
      if (last != null) assert.ok(Math.abs(floor - last) < 0.039, 'vertical jump at ' + s);
      if (s < -0.45) assert.ok(Math.abs(floor - y - 0.3) < 0.01);
      if (s > 0.18 && s < 0.62) assert.ok(Math.abs(floor - y - 0.262) < 0.00001);
      for (const u of [-0.21, 0, 0.21]) {
        const player = { x: px + nz * u, z: pz - nx * u };
        assert.equal(ctx.contacts.collide(player, 0.38, { yLo: floor + 0.49, yHi: floor + 1.8 }), false);
      }
      last = floor;
      length += 0.025;
    }
    assert.ok(length > 2.5);
    assert.equal(ctx.contacts.floor(x, z, y + 0.11), -Infinity);
  }
});

test('both open wickets are walkable, fences, gate leaves, bin and trunks are solid', (t) => {
  const { tick, collides, ctx } = scene(t);
  tick(3);
  for (const [x, side] of [
    [5.94, 1],
    [19.05, -1],
  ]) {
    for (let d = 5.1; d < 9.5; d += 0.05) {
      assert.equal(collides(x, d * side, 0.49), false);
      if (d < 6 || d > 9.1) continue;
      const [X, , Z] = worldPoint({ x, z: d * side });
      assert.ok(Number.isFinite(ctx.contacts.floor(X, Z, 223)));
    }
  }
  for (const [s, d] of [
    [4.99, 7.23],
    [20.01, -7.21],
    [9.1, 6.14],
    [23, -6.18],
    [19.5, 8.03],
    [11.86, 10.57],
    [22.64, -10.51],
    [49.94, 8.01],
  ])
    assert.ok(collides(s, d, 0.16), 'missing contact at ' + [s, d]);
  // The actual narrow mailboxes also have a contact above the plinth.
  const [x, , z] = worldPoint({ x: 4.953, z: 6.04 });
  assert.ok(ctx.contacts.collide({ x, z }, 0.03, { yLo: 222.82, yHi: 223 }));
});

test('pavements, existing trees, lamp poles and drives retain their clearances', (t) => {
  const { tick, collides } = scene(t);
  tick(3);
  for (let s = 1; s < 62; s += 0.2) {
    assert.equal(collides(s, edge(s, 1) - 0.62, 0.49), false, 'right ' + s);
    if (s < 36) {
      assert.equal(collides(s, 0, 1.8), false);
      assert.equal(collides(s, edge(s, -1) + 0.52, 0.47), false);
    }
  }
  for (const [s, d] of [
    [9.188, 13.736],
    [25.247, -13.822],
    [20.707, -15.89],
    [24.236, -18.436],
    [37.158, 4.917],
    [3.15, -4.954],
    [15.64, -5.04],
  ])
    assert.equal(collides(s, d, 0.55), false);
  for (const [x, side] of [
    [26.75, -1],
    [27.58, 1],
    [43.86, 1],
  ]) {
    for (let d = 4; d < 12; d += 0.15) assert.equal(collides(x, d * side, 1.51), false);
  }
});

test('winter retains woody crowns, stops visitors, and leaves no summer flowers', (t) => {
  const { ctx, tick } = scene(t);
  tick(3);
  const butterfly = ctx.group.getObjectByName('Pieris');
  assert.ok(butterfly.visible);
  const start = butterfly.position.clone();
  tick(12);
  assert.ok(start.distanceTo(butterfly.position) > 0.02);
  ctx.climate.bare = true;
  tick();
  assert.equal(butterfly.visible, false);
  for (const lot of ctx.group.children) {
    assert.ok(lot.getObjectByName('wood').visible);
    assert.equal(lot.getObjectByName('shoots').visible, false);
    assert.equal(lot.getObjectByName('flowers').visible, false);
  }
  ctx.climate.bare = false;
  ctx.climate.rain = 1;
  tick();
  assert.equal(butterfly.visible, false);
  assert.ok(ctx.group.getObjectByName('shoots').visible);
});

test('distant foliage is instanced, thins with distance and shares its buffers across plots', (t) => {
  const { ctx, tick } = scene(t);
  tick(3);
  const leaves = ctx.group.getObjectByName('shoots');
  const near = leaves.geometry,
    n = leaves.count;
  let meshes = 0;
  ctx.group.traverse((m) => {
    if (!m.isMesh) return;
    meshes++;
    for (const a of Object.values(m.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
    if (m.isInstancedMesh) assert.ok(m.instanceMatrix.array.every(Number.isFinite));
  });
  assert.ok(meshes <= 20);
  ctx.camera.position.set(1690, 223, -3750);
  tick();
  assert.ok(leaves.count < n * 0.5 && leaves.geometry.index.count < near.index.count * 0.2);
  assert.ok(leaves.geometry.attributes.position.count <= 42);
  for (const plot of ctx.group.children) assert.equal(plot.getObjectByName('shoots').geometry, leaves.geometry);
  assert.equal(leaves.castShadow, false);
});

test('streaming in a changed plan, damage, quality switches and disposal leave no stale bodies', (t) => {
  const { ctx, tick, layer, models } = scene(t);
  const original = ctx.grass.localPaving;
  ctx.world.terrain.ready = () => false;
  tick(4);
  assert.equal(ctx.group.children.length, 0);
  ctx.world.terrain.ready = () => true;
  tick(3);
  assert.equal(ctx.group.children.length, 3);
  assert.ok(ctx.grass.localPaving(-1, 0));
  assert.ok(ctx.grass.localPaving(1599.45, -3768));
  const model = models.get(141563488);
  model.damaged = true;
  tick();
  assert.equal(ctx.group.children.length, 2);
  assert.equal(ctx.contacts.floor(1599.45, -3768, 223), -Infinity);
  model.damaged = false;
  const { plan } = model;
  model.plan = { ...plan, entrance: { ...plan.entrance, x: plan.entrance.x + 3 } };
  tick();
  assert.equal(ctx.group.children.length, 2);
  model.plan = plan;
  tick();
  assert.equal(ctx.group.children.length, 3);
  ctx.settings.preset = 'high';
  tick();
  assert.equal(ctx.group.children.length, 0);
  assert.equal(ctx.grass.localPaving, original);
  ctx.settings.preset = 'ultra';
  tick(3);
  const resources = new Set();
  ctx.group.traverse((m) => {
    if (!m.isMesh) return;
    resources.add(m.material);
    resources.add(m.geometry);
    if (m.customDepthMaterial) resources.add(m.customDepthMaterial);
    if (m.isInstancedMesh) resources.add(m);
  });
  let released = 0;
  for (const r of resources) r.addEventListener('dispose', () => released++);
  const replacement = () => true;
  ctx.grass.localPaving = replacement;
  layer.dispose();
  layer.dispose();
  tick();
  assert.equal(ctx.grass.localPaving, replacement);
  assert.equal(ctx.group.children.length, 0);
  assert.equal(released, resources.size);
  for (const index of [ctx.contacts.walls, ctx.contacts.paths, ctx.contacts.posts]) assert.equal(index.size, 0);
});

test('the walking controller crosses the inside edge of every sill in both directions without falling', async (t) => {
  const { Player } = await import('../js/player.js');
  const { ctx, tick } = scene(t);
  tick(3);
  const input = { moveX: 0, moveZ: -1, keys: new Set(['KeyW']) };
  // Surveyed floor cut from the entry plane, including the green
  // doorway's off-centre approach around the interior cupboard.
  const cut = new Map([
    [141563488, 0.52],
    [141563563, 0.71],
    [141567566, 0.81],
  ]);
  for (const [id, x, z, nx, nz, y] of doors) {
    const supportY = (X, Z, maxY) => {
      const offset = (X - x) * nx + (Z - z) * nz;
      const base = offset < -cut.get(id) ? y + 0.3 : y;
      return Math.max(ctx.contacts.floor(X, Z, maxY), base);
    };
    const world = { ...ctx.world, supportY, collide: ctx.contacts.collide.bind(ctx.contacts) };
    for (const dir of [-1, 1]) {
      const d = dir === 1 ? -1.12 : 1.06;
      const yaw = Math.atan2(-nx * dir, -nz * dir);
      const player = new Player(new Group(), x + nx * d, z + nz * d, yaw, 'test:1');
      player.y = supportY(player.pos.x, player.pos.z, 223);
      player.grounded = true;
      for (let i = 0; i < 66; i++) {
        player.update(1 / 60, { input, world, camYaw: yaw });
        assert.ok(player.grounded, 'floor discontinuity at ' + id + ' step ' + i);
      }
      const delta = (player.pos.x - x) * nx + (player.pos.z - z) * nz - d;
      assert.ok(delta * dir > 2.24);
    }
  }
});

test('contact triangles use the rendered corners and diagonals even on the sloping kerb', (t) => {
  const { ctx, tick } = scene(t);
  const surfaces = [];
  const register = ctx.contacts.triangle.bind(ctx.contacts);
  ctx.contacts.triangle = (a, b, c) => {
    surfaces.push([a, b, c]);
    return register(a, b, c);
  };
  tick(3);
  const faces = [];
  for (const node of ctx.group.children) {
    const ground = node.getObjectByName('stone');
    const g = ground.geometry;
    const points = Array.from({ length: g.attributes.position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(ground.matrixWorld),
    );
    for (let i = 0; i < g.index.count; i += 3) faces.push([0, 1, 2].map((j) => points[g.index.getX(i + j)]));
  }
  const unseen = surfaces.filter((tri) => {
    const corners = tri.map((p) => new Vector3(...p));
    return !faces.some(
      (face) =>
        face[0].distanceToSquared(corners[0]) < 1e-9 &&
        face[1].distanceToSquared(corners[1]) < 1e-9 &&
        face[2].distanceToSquared(corners[2]) < 1e-9,
    );
  });
  // Only the two original steps per house live in a different renderer.
  assert.equal(unseen.length, doors.length * 4);
  for (const tri of unseen) {
    assert.ok(
      doors.some(([, x, z, nx, nz, y]) =>
        tri.every(([X, Y, Z]) => {
          const distance = (X - x) * nx + (Z - z) * nz;
          return (
            Math.hypot(X - x, Z - z) < 1.3 &&
            distance > -0.121 &&
            distance < 0.645 &&
            (Math.abs(Y - y - 0.262) < 0.00001 || Math.abs(Y - y - 0.295) < 0.00001)
          );
        }),
      ),
    );
  }
});
