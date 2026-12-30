import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTouchDevice, markStart, interruptedStart } from '../js/mobile.js';
import { planCarRings, planRings, windowCost } from '../js/streamplan.js';
import { carControls } from '../js/carcontrol.js';
import { installTouch, stickVector, touchHint } from '../js/touch.js';
import { bindIgnition } from '../js/ignition.js';

test('phone controls follow touch hardware, independent of resolution and orientation', () => {
  const fine = () => ({ matches: false });
  assert.equal(isTouchDevice({ maxTouchPoints: 5, userAgent: 'Mozilla/5.0 (iPhone)' }, fine), true);
  assert.equal(isTouchDevice({ maxTouchPoints: 5, platform: 'MacIntel' }, fine), true);
  assert.equal(isTouchDevice({ maxTouchPoints: 1, userAgent: 'Android' }, fine), true);
  assert.equal(isTouchDevice({ maxTouchPoints: 1 }, () => ({ matches:true })), true);
  assert.equal(isTouchDevice({ maxTouchPoints: 10, platform: 'Win32' }, fine), false);
  assert.equal(isTouchDevice({ maxTouchPoints: 0, platform: 'MacIntel' }, fine), false);
  assert.equal(isTouchDevice(undefined), false);
});

test('only an interrupted startup in the same tab leaves a temporary notice', () => {
  const tab = new EventTarget();
  const data = new Map();
  tab.sessionStorage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k,v) => data.set(k,v),
    removeItem: k => data.delete(k),
  };
  assert.equal(interruptedStart(tab), false);
  const finish = markStart(tab);
  assert.equal(interruptedStart(tab), true);
  finish();
  assert.equal(interruptedStart(tab), false);
  markStart(tab);
  tab.dispatchEvent(new Event('pagehide'));
  assert.equal(interruptedStart(tab), false);
  markStart(tab);
  for (const k of data.keys()) data.set(k, String(Date.now() - 601000));
  assert.equal(interruptedStart(tab), false);
  const restricted = { get sessionStorage() { throw Error('disabled'); } };
  assert.equal(interruptedStart(restricted), false);
  assert.equal(markStart(restricted), undefined);
});

test('phone window stays bounded at street level, in an open view and at speed', () => {
  assert.equal(windowCost(planCarRings(0, 1).view,0,0).cells, 9);
  assert.deepEqual(planCarRings(0, 2), { view:2, shell:0, far:0 });
  assert.equal(windowCost(2,0,0).cells, 25);
  assert.equal(windowCost(4,0,0).cells, 81);
  assert.equal(planCarRings(70, 2, 1).shell, 1);
  for (const speed of [0,70,200,600]) for (const agl of [0,100,400]) {
    const {view,shell,far} = planRings(speed, agl, 2);
    assert.equal(view, 2);
    assert.ok(view + shell + far <= 8);
  }
});

test('hints use the same labels as the current on-screen buttons', () => {
  const keys = ['E', 'F', 'U', 'M'].map(textContent => ({textContent}));
  const hint = { querySelectorAll: () => keys };
  touchHint(hint, true);
  assert.deepEqual(keys.map(k => k.textContent), ['Ven', 'Světla', 'Doplnit', 'Mapa']);
  keys[0].textContent = 'E';
  touchHint(hint, false);
  assert.equal(keys[0].textContent, 'Akce');
});

test('thumbstick has a dead zone, proportional throttle and a circular limit', () => {
  assert.deepEqual(stickVector(2,1,40), { mx:0, mz:0, sprint:false });
  assert.deepEqual(stickVector(0,0,40), { mx:0, mz:0, sprint:false });
  const a = stickVector(0,-20,40);
  assert.ok(a.mz < 0 && a.mz > -1 && !a.sprint);
  const b = stickVector(60,80,40);
  assert.equal(Math.hypot(b.mx,b.mz), 1);
  assert.equal(b.sprint, true);
});

// Use actual pointer listeners and key bindings. No renderer or OS mouse required.
class Node extends EventTarget {
  children = [];
  style = {};
  dataset = {};
  classList = { add(){}, remove(){}, toggle(){} };
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left:0, top:0, width:120, height:120 }; }
  fire(type, pointerId, clientX=60, clientY=60) {
    this.dispatchEvent(Object.assign(new Event(type), {pointerType:'touch', button:0, pointerId, clientX, clientY}));
  }
}
test('walk and look together, no stuck keys after cancel, blur, a modal or a vehicle switch', () => {
  globalThis.document = Object.assign(new Node(), { createElement:()=>new Node(), body:new Node() });
  globalThis.window = new Node();
  globalThis.MutationObserver = class { observe(){} };
  const canvas = new Node(), hud = new Node(), log = [];
  const input = {
    dragX:0, dragY:0, mouse:{}, touch:{}, keys:new Set(), trigger:code=>log.push(code),
    get moveZ(){return this.touch.mz;}, get moveX(){return this.touch.mx;},
  };
  const car = { speed:0 };
  const ignition = bindIgnition(window, () => car, () => true, () => log.push('start'), () => log.push('lights'));
  const arms = {};
  const update = installTouch({hud, canvas, input, ignition, arms, blocked:()=>false});
  update('foot');
  const root = hud.children[0], [pad,, buttons] = root.children;
  const control = code => buttons.children.find(n=>n.dataset.control===code);
  pad.fire('pointerdown',1);
  pad.fire('pointermove',1,60,8);
  pad.fire('pointerdown',3);
  pad.fire('pointerup',3);
  assert.ok(input.keys.has('ShiftLeft') && input.moveZ === -1);
  canvas.fire('pointerdown',2);
  canvas.fire('pointermove',2,80,90);
  assert.deepEqual([input.dragX,input.dragY],[30,45]);
  canvas.fire('pointercancel',2);
  assert.equal(input.moveZ,-1);
  control('KeyE').fire('pointerdown',4);
  assert.deepEqual(log,['KeyE']);
  control('KeyE').fire('lostpointercapture',4);
  assert.ok(!input.keys.has('KeyE'));
  control('attack').fire('pointerdown',5);
  assert.ok(input.touchAttack && input.leftPressed);
  update('car');
  assert.ok(!input.touch.active && !input.touchAttack && !input.leftPressed && !input.keys.size);
  pad.fire('pointerdown',6,60,20);
  control('Space').fire('pointerdown',7);
  control('KeyF').fire('pointerdown',8);
  assert.deepEqual(carControls(input,1), { gas:1, steer:0, both:false, brake:true, throttle:1 });
  window.dispatchEvent(new Event('blur'));
  assert.ok(!input.touch.active && !input.keys.size && !ignition.step(Infinity));
  assert.deepEqual(log,['KeyE','Space']);
  control('KeyF').fire('pointerdown',9);
  control('KeyF').fire('pointerup',9);
  assert.deepEqual(log,['KeyE','Space','lights']);
  control('KeyF').fire('pointerdown',19);
  control('KeyF').fire('pointerup',18);
  ignition.step(performance.now()+650);
  control('KeyF').fire('pointerup',19);
  assert.deepEqual(log,['KeyE','Space','lights','start']);
  assert.ok(control('KeyU').hidden);
  update('car',true);
  assert.equal(control('KeyU').hidden,false);
  control('KeyU').fire('pointerdown',20);
  assert.ok(ignition.step(performance.now()+500));
  update('car',false);
  assert.ok(!ignition.step(Infinity));
  control('KeyF').fire('pointerdown',21);
  control('KeyF').fire('pointercancel',21);
  ignition.step(Infinity);
  assert.deepEqual(log,['KeyE','Space','lights','start']);
  pad.fire('pointerdown',10,60,20);
  document.body.dataset.panelOpen = '1';
  update('car');
  assert.ok(root.hidden && !input.touch.active);
  pad.fire('pointerdown',11);
  assert.equal(input.touch.active,false);
  delete document.body.dataset.panelOpen;
  arms.gun = {key:2};
  update('car');
  control('aim').fire('pointerdown',14);
  control('attack').fire('pointerdown',15);
  control('Space').fire('pointerdown',16);
  assert.ok(input.mouse.right && input.touchAttack && input.keys.has('Space'));
  control('attack').fire('pointercancel',15);
  assert.ok(input.mouse.right && !input.touchAttack && !input.leftPressed);
  update('ride');
  assert.ok(!control('attack') && !input.mouse.right && !input.keys.size);
  arms.gun = null;
  update('foot');
  control('Space').fire('pointerdown',12);
  control('Space').fire('pointerup',12);
  assert.equal(input.touch.jump, true);
  pad.fire('pointerdown',13,60,8);
  control('attack').fire('pointerdown',17);
  document.dispatchEvent(new Event('atc:orientation'));
  pad.fire('pointermove',13,60,10);
  control('attack').fire('pointerup',17);
  assert.ok(!input.touch.jump && !input.touch.active && !input.keys.size && !input.touchAttack);
  assert.ok(!input.leftPressed && !input.leftReleased);
  update('car');
  control('KeyF').fire('pointerdown',18);
  document.dispatchEvent(new Event('atc:orientation'));
  control('KeyF').fire('pointerup',18);
  assert.ok(!ignition.step(Infinity));
  assert.deepEqual(log,['KeyE','Space','lights','start','Space','Space']);
  pad.fire('pointerdown',22,60,8);
  canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.ok(!input.touch.jump && !input.touch.active && !input.keys.size);
});
