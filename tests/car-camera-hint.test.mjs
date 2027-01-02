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
      tag, children:[], setAttribute() {}, append(...children) { this.children.push(...children); }, remove() { hud.delete(this); },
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
  const frame = (fp = false, pin) => { hint.update(game, player, fp, pin); return hud.size; };
  const labels = () => [...hud].flatMap(h => h.children.map(row =>
    row.children.map(c => c.textContent ?? c).join('')));
  return { game, player, doc, hint, create, frame, hud, disk, styles, labels };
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
  assert.ok(!hint.startInCabin({armourKind:'tank'}));
  for (const kind of ['truck','bus','trolleybus','semi']) {
    game.car = player.inCar = { kind };
    assert.ok(!hint.startInCabin(game.car));
    assert.equal(frame(), 0);
    hint.switched(game.car);
  }
  game.car = player.inCar = car;
  assert.equal(frame(), 1);
  assert.equal(disk.size, 2);
});

test('temporary interruptions, changing vehicles and many frames never acknowledge the hint', t => {
  const { doc, hint, frame, hud, disk, game, player, labels } = fixture(t);
  assert.equal(frame(), 1);
  const [first] = hud;
  assert.deepEqual(labels(), ['Stiskni C pro změnu pohledu']);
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
  assert.ok(hint.startInCabin(game.car));
  assert.equal(frame(), 1);
  hint.switched(game.car);
  assert.equal(hud.size, 0);
  game.car = player.inCar = { kind: 'fabia' };
  assert.equal(frame(), 0);
  game.car = player.inCar = { kind: 'octavia', ignition:'running', speed:5 };
  const again = create();
  assert.equal(again.startInCabin(game.car),false);
  again.update(game, player);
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
  doc.blocked=true;
  assert.equal(frame(),0);
  doc.blocked=false;
  assert.equal(frame(),1);
  assert.ok(hint.startInCabin(game.car));
  hint.switched(game.car);
  assert.equal(frame(),0);
  hint.character(b);
  assert.equal(frame(),1);
  hint.switched(game.car);
  const again=create();
  for (const id of [a,b]) {
    again.character(id);
    assert.equal(again.startInCabin(game.car),false);
    again.update(game,player);
    assert.equal(hud.size,0);
  }
});

test('the first driver gets C at rest alongside F and keeps it through ignition and driving',t=>{
  const {game,hint,frame,labels,disk}=fixture(t);
  const car=game.car;
  Object.assign(car,{speed:0,ignition:'off',fuel:30});
  assert.ok(hint.startInCabin(car));
  frame(true);
  assert.deepEqual(labels(),['Stiskni C pro změnu pohledu','Podrž F pro nastartování']);
  for (const [ignition,speed] of [['cranking',0],['running',0],['running',12],['off',0]]) {
    Object.assign(car,{ignition,speed});
    frame(true);
    assert.deepEqual(labels(),['Stiskni C pro změnu pohledu']);
    assert.equal(disk.get('atc-car-camera-used'),undefined);
  }
  hint.switched(car);
  assert.deepEqual(labels(),[]);
  assert.equal(hint.startInCabin(car),false);
});

for (const touch of [false,true]) {
  test('switching before ignition keeps only the start hint, touch='+touch,t=>{
    const {game,hint,frame,labels,disk,styles} = fixture(t,touch);
    const car = game.car;
    Object.assign(car,{speed:0,ignition:'off'});
    frame(true);
    assert.equal(styles.has('car-camera-tip'),touch);
    hint.switched(car);
    assert.equal(hint.starting,true);
    assert.deepEqual(labels(),[touch?'Podrž Světla pro nastartování':'Podrž F pro nastartování']);
    assert.equal(disk.get('atc-car-camera-used-start'),undefined);
    assert.equal(styles.size,0);
    car.ignition='running';
    assert.equal(frame(),0);
    assert.equal(disk.get('atc-car-camera-used-start'),'1');
  });

  test('Kuba sends a separate GPS tip only outside the cabin, touch='+touch,t=>{
    const {game,player,hint,frame,labels,styles,doc} = fixture(t,touch);
    const car = game.car, pin = {x:120,z:45};
    hint.switched(car);
    assert.equal(frame(false,pin),0);
    hint.kubaLocation(pin);
    frame(true,pin);
    assert.deepEqual(labels(),[]);
    assert.equal(frame(false,pin),0);
    game.car=player.inCar=null;
    hint.kubaLocation(pin);
    assert.equal(frame(false,pin),0);
    game.car=player.inCar=car;
    doc.blocked=true;
    assert.equal(frame(false,pin),0);
    doc.blocked=false;
    frame(false,pin);
    assert.deepEqual(labels(),[touch?'Klepni na Kamera pro zobrazení GPS':'Stiskni C pro zobrazení GPS']);
    assert.equal(styles.has('car-camera-tip'),touch);
    hint.switched(car);
    assert.deepEqual(labels(),[]);
    assert.equal(styles.size,0);
    assert.equal(frame(false,pin),0);
    hint.kubaLocation(pin);
    assert.equal(frame(false,pin),1);
    assert.equal(frame(false,{...pin}),0);
  });
}

test('first entry after receiving a pin shows only the ordinary camera lesson',t=>{
  const {hint,frame,labels}=fixture(t);
  const pin={};
  hint.kubaLocation(pin);
  frame(true,pin);
  assert.deepEqual(labels(),['Stiskni C pro změnu pohledu']);
});
