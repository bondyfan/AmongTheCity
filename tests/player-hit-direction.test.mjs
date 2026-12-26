import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera } from '../libs/three.module.js';
import * as vitals from '../js/vitals.js';
import { createDirectionHUD } from '../js/player-hit/direction.js';

function fixture(t) {
  const nodes = new Set();
  const previous = globalThis.document;
  globalThis.document = {
    getElementById: id => id === 'hud' && { append: el => nodes.add(el) },
    createElement: () => ({
      style: { setProperty(key, value) { this[key] = value; } },
      setAttribute() {}, remove() { nodes.delete(this); },
    }),
  };
  const camera = new PerspectiveCamera(65, 16 / 9);
  const hud = createDirectionHUD();
  t.after(() => {
    hud.dispose();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const frame = (dt = .08) => {
    hud.update(dt, camera);
    return Array.from(nodes, ({style}) => ({
      angle: parseFloat(style['--bearing']), radius: parseFloat(style['--radius']),
      alpha: Number(style.opacity),
    }));
  };
  return { hud, camera, frame, nodes };
}

function shot(x, z, extra) {
  return { point: { x: 27, y: 1, z: -11 }, source: { x: 27 + x, y: 6, z: -11 + z },
    damage: 12, armor: 0, kind: 'police', ...extra };
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
function direction({angle}, degrees) {
  near(Math.cos(angle - degrees * Math.PI / 180), 1);
}

test('all eight bearings, simultaneously, clockwise from camera forward', t => {
  const {hud, camera, frame} = fixture(t);
  const sides = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
  for (const [x,z] of sides) hud.hit(shot(x,z));
  for (camera.aspect of [16/9, 21/9, 320/640, 844/390]) {
    const arcs = frame(.025);
    assert.equal(arcs.length, 8);
    arcs.forEach((arc, i) => {
      direction(arc, 45 * i);
      const x = Math.sin(arc.angle) * arc.radius / camera.aspect;
      const y = -Math.cos(arc.angle) * arc.radius;
      near(Math.hypot(x, y), 39);
      assert.ok(arc.alpha > 0);
    });
  }
});

test('an impact keeps its original world bearing across camera translation, pitch and turns', t => {
  const {hud, camera, frame} = fixture(t);
  const rig = new Group();
  rig.add(camera);
  const event = shot(0,-12);
  hud.hit(event);
  event.source.x += 70;
  event.point.z -= 42;
  camera.position.set(1,1.7,-20);
  camera.rotation.x = -.3;
  direction(frame()[0], 0);
  rig.rotation.y = -Math.PI / 2;
  direction(frame()[0], -90);
  rig.rotation.y = Math.PI;
  direction(frame()[0], 180);
  rig.rotation.y = Math.PI / 4;
  camera.rotation.x = -Math.PI / 2;
  direction(frame()[0], 45);
});

test('unknown, vertical, malformed and zero-loss hits leave no marker, armour alone counts', t => {
  const {hud, frame} = fixture(t);
  for (const e of [null, shot(0,0), shot(0,1,{source:null}), shot(1,1,{point:null}),
    shot(NaN,1), shot(1,Infinity), shot(1,1,{damage:0}), shot(1,1,{damage:-1,armor:NaN})]) hud.hit(e);
  assert.deepEqual(frame(), []);
  hud.hit(shot(-1,0,{damage:0, armor:8, kind:'pvp'}));
  direction(frame()[0], -90);
});

test('a duplicate cannot restart the fade, even after expiry', t => {
  const {hud, frame} = fixture(t);
  const event = shot(1,1);
  hud.hit(event);
  const rise = frame(.016)[0].alpha;
  const peak = frame(.05)[0].alpha;
  const fading = frame(.52)[0].alpha;
  assert.ok(rise > 0 && rise < peak && fading > 0 && fading < peak);
  hud.hit(event);
  assert.ok(frame(.2)[0].alpha < fading);
  assert.deepEqual(frame(.5), []);
  hud.hit(event);
  assert.deepEqual(frame(), []);
});

test('a burst crossing the rear seam refreshes one arc without flicker or excess opacity', t => {
  const {hud, frame} = fixture(t);
  hud.hit(shot(.03,1));
  let alpha = frame()[0].alpha;
  for (let i=0; i<100; i++) {
    hud.hit(shot(i % 2 ? .03 : -.03, 1));
    const arcs = frame(.02);
    assert.equal(arcs.length, 1);
    assert.ok(arcs[0].alpha >= alpha && arcs[0].alpha <= .92);
    alpha = arcs[0].alpha;
  }
  near(alpha,.92);
  hud.hit(shot(0,-1,{damage:1e6}));
  const arcs = frame();
  assert.equal(arcs.length,2);
  near(arcs[1].alpha,.92);
  direction(arcs[1],0);
  assert.deepEqual(frame(2), []);
});

test('a burst between two close bearings cannot layer their brightness', t => {
  const {hud, frame} = fixture(t);
  hud.hit(shot(-.27,-1,{damage:75}));
  hud.hit(shot(.27,-1));
  assert.equal(frame().length,2);
  hud.hit(shot(0,-1));
  const arcs = frame(0);
  assert.equal(arcs.length,1);
  direction(arcs[0],0);
  near(arcs[0].alpha,.92);
});

test('reset clears pending and visible arcs, accepts the next life, disposal is final', t => {
  const {hud, nodes, frame} = fixture(t);
  for (let i=0; i<16; i++) hud.hit(shot(Math.sin(i*Math.PI/8),Math.cos(i*Math.PI/8)));
  assert.equal(frame().length,8);
  hud.hit(shot(0,-1));
  hud.reset();
  assert.equal(nodes.size,0);
  assert.deepEqual(frame(),[]);
  hud.hit(shot(1,0));
  direction(frame()[0],90);
  hud.dispose();
  hud.hit(shot(-1,0));
  assert.equal(nodes.size,0);
  assert.deepEqual(frame(),[]);
});

test('a lethal hit clears all bearings before drawing, revive starts clean', t => {
  const {hud, frame} = fixture(t);
  t.after(vitals.reset);
  hud.hit(shot(0,-1));
  assert.equal(frame().length,1);
  vitals.damage(vitals.hpMax(), 'postřelení');
  hud.hit(shot(0,1,{damage:100}));
  assert.deepEqual(frame(),[]);
  vitals.revive();
  assert.deepEqual(frame(),[]);
  hud.hit(shot(-1,0));
  direction(frame()[0],-90);
});
