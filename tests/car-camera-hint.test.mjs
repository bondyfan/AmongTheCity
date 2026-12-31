import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarCameraHint } from '../js/car-camera-hint.js';
import { useSaves } from '../js/account-saves.js';

function fixture(t, touch = false) {
  const game = { mode: 'play', car: { kind: 'octavia', ignition:'running', speed:5 } };
  const player = { inCar: game.car, seat: 0 };
  const hud = new Set(), styles = new Set();
  const disk = new Map([['atc-save-free-welcome', 'original']]);
  const button = { classList: { add: name => styles.add(name), remove: name => styles.delete(name) } };
  const doc = {
    body: { classList: { contains: name => doc[name] } },
    getElementById: id => id === 'hud' ? { append: el => hud.add(el) } : doc.loading,
    querySelector: q => q.startsWith('.db-count') ? doc.cue : button,
    createElement: tag => ({
      tag, setAttribute() {}, append(...children) { this.children = children; }, remove() { hud.delete(this); },
    }),
  };
  const originals = ['document', 'localStorage'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => {
    useSaves(null);
    for (const [k,d] of originals) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  });
  Object.defineProperties(globalThis, {
    document: { configurable: true, value: doc },
    localStorage: { configurable: true, value: {
      getItem: k => disk.get(k), setItem: (k,v) => disk.set(k,v),
    } },
  });
  const create = () => createCarCameraHint({ touch, blocked: () => doc.blocked });
  const hint = create();
  const frame = () => { hint.update(game, player,hud.size||styles.size ? 0 : 5); return hud.size; };
  return { game, player, doc, hint, create, frame, hud, disk, styles };
}

test('only the seated driver, not an approach, a passenger or another machine', t => {
  const { game, player, frame, hint, disk } = fixture(t);
  const car = game.car;
  for (const change of [{ boarding: {} }, { exiting: {} }, { seat: 1 }, { inCar: {} }, { held: 0 }, { ragdoll: true }]) {
    const previous = { ...player };
    Object.assign(player, change);
    assert.equal(hint.canSwitch(game, player), false);
    assert.equal(frame(), 0);
    for (const k of Object.keys(change)) player[k] = previous[k];
  }
  game.car = null;
  for (const seat of [null, car, { reheat: 0 }, { rotorSpeed: 0 }]) {
    player.inCar = seat;
    assert.equal(frame(), 0);
    assert.equal(hint.canSwitch(game, player), false);
  }
  for (const kind of ['truck','bus','trolleybus','semi']) {
    game.car = player.inCar = { kind };
    assert.equal(frame(), 0);
    hint.switched(game.car);
  }
  game.car = player.inCar = car;
  assert.equal(frame(), 1);
  assert.equal(disk.size, 2);
});

test('temporary interruptions, changing vehicles and many frames never acknowledge the hint', t => {
  const { doc, hint, frame, hud, disk, game, player } = fixture(t);
  assert.equal(frame(), 1);
  const [first] = hud;
  assert.equal(first.children.map(c => c.textContent ?? c).join(''), 'Stiskni C pro přepnutí kamery');
  for (let i=0; i<5000; i++) frame();
  assert.deepEqual([...hud], [first]);
  for (const [k, v] of Object.entries({ blocked:true, 'story-cinema':true, 'db-arriving':true, loading:true, hidden:true,
    activeElement:{tagName:'INPUT'} })) {
    doc[k] = v;
    assert.equal(hint.canSwitch(game, player), false);
    assert.equal(frame(), 0);
    doc[k] = null;
    assert.equal(frame(), 1);
  }
  game.car = player.inCar = null;
  assert.equal(frame(), 0);
  doc.cue = 'TEĎ!';
  game.car = player.inCar = { kind:'fabia', ignition:'running', speed:5 };
  assert.equal(frame(), 0);
  doc.cue = '';
  assert.equal(frame(), 1);
  assert.equal(disk.size, 2);
});

test('one switch per local profile, across the temporary race career, reload and another car', t => {
  const { game, player, hint, create, frame, hud, disk } = fixture(t);
  useSaves({ uid: 'one' });
  assert.equal(frame(), 1);
  hint.switched(game.car);
  assert.equal(hud.size, 0);
  game.car = player.inCar = { kind: 'fabia' };
  assert.equal(frame(), 0);
  game.car = player.inCar = { kind: 'octavia', ignition:'running', speed:5 };
  create().update(game, player);
  assert.equal(hud.size, 0);
  assert.deepEqual([...disk], [['atc-save-free-welcome', 'original'], ['one:atc-car-camera-used-start','1'], ['one:atc-car-camera-used', '1']]);
  useSaves({ uid: 'two' });
  assert.equal(frame(), 1);
  useSaves({ uid: 'one' });
  assert.equal(frame(), 0);
  useSaves(null);
  assert.equal(frame(), 1);
});

test('switch before the next HUD frame, with storage disabled', t => {
  const { game, hint, frame } = fixture(t);
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, get() { throw Error('blocked'); } });
  hint.switched(game.car);
  assert.equal(frame(), 0);
});

test('touch highlights the existing camera control and leaves the keyboard prompt out', t => {
  const { game, hint, frame, doc, styles } = fixture(t, true);
  assert.equal(frame(), 0);
  assert.ok(styles.has('car-camera-tip'));
  doc.blocked = true;
  frame();
  assert.equal(styles.size, 0);
  doc.blocked = false;
  frame();
  hint.switched(game.car);
  assert.equal(styles.size, 0);
  frame();
  assert.equal(styles.size, 0);
});

test('each new roster character learns C independently of the original profile',t=>{
  const {game,player,hint,create,frame,hud,doc}=fixture(t);
  const a='a'.repeat(32),b='b'.repeat(32);
  hint.switched(game.car);
  hint.character(a);
  assert.equal(frame(),1);
  hint.update(game,player,4);
  doc.blocked=true;
  hint.update(game,player,8);
  doc.blocked=false;
  assert.equal(frame(),1);
  hint.update(game,player,3.2);
  assert.equal(hud.size,0);
  assert.equal(frame(),0);
  hint.character(b);
  assert.equal(frame(),1);
  hint.switched(game.car);
  const again=create();
  for (const id of [a,b]) {
    again.character(id);
    again.update(game,player,.1);
    assert.equal(hud.size,0);
  }
});

test('hold F first, wait for the motor and actual movement before counting five seconds',t=>{
  const {game,player,hint,hud}=fixture(t);
  const car=game.car;
  const step=dt=>hint.update(game,player,dt);
  const text=()=>[...hud][0]?.children.map(c=>c.textContent ?? c).join('');
  Object.assign(car,{speed:0,ignition:'off',fuel:30});
  step(15);
  assert.equal(text(),'Podrž F pro nastartování');
  car.ignition='cranking';
  step(2);
  assert.equal(hud.size,0);
  car.ignition='running';
  step(60);
  assert.equal(hud.size,0);
  car.speed=-1;
  step(4.9);
  assert.equal(hud.size,0);
  step(.11);
  assert.equal(text(),'Stiskni C pro přepnutí kamery');
  hint.switched(car);
  Object.assign(car,{speed:0,ignition:'off'});
  step(10);
  assert.equal(hud.size,0);
});

test('switching camera before ignition leaves the first start hint visible', t => {
  const {game,player,hint,hud,disk,styles} = fixture(t,true);
  const car = game.car;
  Object.assign(car,{speed:0,ignition:'off'});
  hint.update(game,player,1);
  hint.switched(car);
  assert.equal(hint.starting,true);
  assert.equal([...hud][0].children[1].textContent,'Světla');
  assert.equal(disk.get('atc-car-camera-used-start'),undefined);
  Object.assign(car,{ignition:'running',speed:2});
  hint.update(game,player,6);
  assert.equal(hud.size,0);
  assert.equal(styles.size,0);
  assert.equal(disk.get('atc-car-camera-used-start'),'1');
});

test('interrupting the engine resets the countdown and time in menus does not advance it', t => {
  const {game,player,hint,hud,doc} = fixture(t);
  const step = dt => hint.update(game,player,dt);
  step(4);
  Object.assign(game.car,{speed:0,ignition:'off'});
  step(3);
  Object.assign(game.car,{speed:2,ignition:'running'});
  step(2);
  doc.blocked = true;
  step(10);
  doc.blocked = false;
  step(2.9);
  assert.equal(hud.size,0);
  step(.11);
  assert.equal(hud.size,1);
});
