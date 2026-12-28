import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootProgress, settledSurvey } from '../js/loading/progress.js';
import { roadProgress } from '../js/road-demand.js';

test('only observed work counts, independently of how long a phase takes', () => {
  const load = bootProgress();
  assert.equal(load.value(), 0);
  assert.equal(load.step('people', 3, 12), 6);
  assert.equal(load.step('graphics'), 14);
  assert.equal(load.step('people', 6, 12), 20);
  assert.equal(load.step('people', 2, 12), 20);
  assert.equal(load.step('terrain', 0, 0), 20);
  assert.equal(load.step('terrain', NaN, 5), 20);
  assert.equal(load.step('missing'), 20);
  assert.equal(load.step('chunks', 50, 100), 30);
  assert.equal(load.step('chunks', 0, 100), 30);
  assert.equal(load.step('chunks', 101, 100), 40);
});

test('only presenting the game completes the bar and a new attempt starts fresh', () => {
  const load = bootProgress();
  for (const phase of ['people','code','graphics','manifest','tiles','scene','terrain','chunks','roads','ready']) {
    load.step(phase);
  }
  assert.equal(load.value(), 99);
  assert.equal(load.complete(), 100);
  assert.equal(load.step('people', 0, 1), 100);
  assert.equal(bootProgress().value(), 0);
});

test('the first paint has the Czech map but no game artwork or made-up percentage', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const splash = html.split('<div class="menu-splash">')[1].split('<div class="loading-art"')[0];
  assert.match(splash, /<h1[^>]*Among The City[\s\S]*<img[^>]*cesko\.svg/);
  assert.doesNotMatch(splash, /progressbar|%/);
  assert.doesNotMatch(html, /assets\/loading\/[^"]+\.webp/);
  assert.match(html, /<div class="loading-footer" hidden>[\s\S]*role="progressbar"/);
});

test('a grade at the survey edge requires every downloaded grid at the latest generation', () => {
  const t = {
    grids: new Map([['0,0', {}], ['0,1', {}]]), _loads: 2, _pending: new Set(),
    _conformed: new Set(['0,1']), _conformTried: new Map([['0,0', 1]]),
  };
  assert.equal(settledSurvey(t), false);
  t._conformTried.set('0,0', 2);
  assert.equal(settledSurvey(t), true);
  t._pending.add('0,2');
  assert.equal(settledSurvey(t), false);
  t._pending.clear();
  t.grids.set('0,2', null);
  assert.equal(settledSurvey(t), false);
  t.grids.set('0,2', {});
  t._conformed.add('0,2');
  t._loads++;
  assert.equal(settledSurvey(t), false);
});

test('roads count final street meshes and distant crossings, excluding stale and pending work', () => {
  assert.equal(roadProgress({}), null);
  const world = {
    _roadPlan: { x: 0, z: 0, r: 0, needed: new Map([['2,0', 0], ['2,1', 1]]) },
    _detail: new Map([['0,0', 'shell'], ['2,0', 'full']]),
    _stale: new Set(['2,0']),
    _farRibbons: new Map([['2,1', null]]),
    _ribbonFlights: new Set(['2,1']),
  };
  assert.deepEqual(roadProgress(world), { ready: 0, total: 3 });
  world._stale.clear();
  world._ribbonFlights.clear();
  assert.deepEqual(roadProgress(world), { ready: 2, total: 3 });
  world._detail.set('0,0', 'full');
  assert.deepEqual(roadProgress(world), { ready: 3, total: 3 });
});

test('the first menu has no static path to the simulation, people bank or 3D runtime', () => {
  const seen = new Set();
  function visit(file) {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    assert.doesNotMatch(file.pathname, /\/(?:main|peopleload|three\.module|renderer|city)\.js$/);
    const code = readFileSync(file, 'utf8');
    const imports = /^(?:import|export)\s+(?:(?:\{[^}]+\}|[^'\n]*?)\s+from\s*)?['"]([^'"]+)['"]/gm;
    for (const [, path] of code.matchAll(imports)) {
      assert.notEqual(path, 'three');
      if (path.startsWith('.')) visit(new URL(path, file));
    }
  }
  for (const script of ['preview', 'launch']) visit(new URL('../js/' + script + '.js', import.meta.url));
  assert.ok(seen.has(new URL('../js/menu.js', import.meta.url).href));
});
