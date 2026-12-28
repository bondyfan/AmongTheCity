import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import './car-canvas.mjs';
import { CarDamageHud } from '../js/car-damage-hud.js';
import { DRIVE_DAMAGE, enginePowerLoss } from '../js/drive-damage.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, Vector3 } = await import('three');
const { Vehicles, dentCar } = await import('../js/vehicles.js');
const { crushImpact } = await import('../js/crumple.js');
const { damageCar, traceCar } = await import('../js/shot-car.js');
const { straighten } = await import('../js/garage.js');
const { strikeVehicle } = await import('../js/wildlife/road.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const svg = html.split('id="car-damage"')[1].split('</svg>')[0];

function fixture(t) {
  const fleet = new Vehicles(new Scene());
  t.after(() => { for (const car of [...fleet.cars]) fleet.remove(car); });
  let writes = 0;
  const shapes = Array.from(svg.matchAll(/data-part="(\w+)"/g), ([, part]) => ({
    dataset:new Proxy({part}, {set(obj,key,v) { writes++; obj[key] = v; return true; }}),
  }));
  const rows = Array.from({length:3}, () => ({dataset:{}}));
  const root = {
    hidden:true, dataset:{}, querySelector:() => ({}),
    querySelectorAll:selector => selector === 'span' ? rows : shapes,
    setAttribute(_, text) { writes++; this.label = text; },
    classList:{ add() { root.hidden = true; }, remove() { root.hidden = false; } },
  };
  const hud = new CarDamageHud(root);
  return {
    add:(kind='octavia') => fleet.add(kind,0,0,0,0x325689),
    read(car) {
      hud.update(car);
      return Object.fromEntries(shapes.filter(s => s.dataset.level).map(s => [s.dataset.part, s.dataset.level]));
    },
    root, rows, writes:() => writes,
  };
}

test('real impacts update the bonnet separately from power loss, including an already dented car', t => {
  const {add, read, root, writes} = fixture(t);
  const car = add();
  dentCar(car,0,.55,-2.16,0,1,.10,.6);
  const light = read(car);
  assert.equal(light.hood, 'minor');
  assert.equal(light.nose, 'minor');
  assert.equal(light.engine, undefined);
  const before = writes();
  read(car);
  assert.equal(writes(), before);
  dentCar(car,0,.55,-2.16,0,1,.65,.78);
  const heavy = read(car);
  assert.equal(heavy.hood, 'major');
  assert.equal(heavy.engine, 'major');
  assert.equal(heavy.fl, 'major');
  assert.equal(heavy.fr, 'major');
  assert.equal(heavy.tail, undefined);
  assert.match(root.label, /Motor, vážné/);
  straighten(car);
  assert.deepEqual(read(car), {});
  assert.equal(root.hidden, true);
});

test('engine and tyres follow actual peak work and wheel intrusion, not cosmetic damage', t => {
  const {add, read} = fixture(t);
  const {powerStart, punctureStart} = DRIVE_DAMAGE;
  const hit = {work:0}, car = add();
  for (const energy of [powerStart-1, powerStart, powerStart+1, punctureStart, punctureStart+1]) {
    crushImpact(car,hit,1.5,energy*1.5,0,-1.98,0,1,false,.8);
    const parts = read(car);
    assert.equal(parts.engine === 'major', enginePowerLoss(car) > 0);
    assert.equal(parts.engine === 'major', energy > powerStart);
    assert.equal(parts.fl, energy > punctureStart ? 'major' : 'minor');
    assert.equal(parts.rr, undefined);
  }
});

test('a scrape stays on its side, a rear impact never marks the bonnet', t => {
  const {add, read} = fixture(t);
  const car = add();
  dentCar(car,-.89,.55,0,1,0,.14);
  assert.deepEqual(read(car), {left:'minor'});
  dentCar(car,0,.55,2.25,0,-1,.16,.4);
  assert.deepEqual(read(car), {left:'minor',tail:'minor'});
});

test('all four tyre and light circuits, high stop light, trailer, repair and seat changes', t => {
  const {add, read, root} = fixture(t);
  const car = add(), twin = add();
  assert.deepEqual(read(car), {});
  assert.equal(root.hidden, true);
  for (const [index, corner] of ['fl','fr','rl','rr'].entries()) {
    damageCar({object:car,part:'tyre',index});
    damageCar({object:car,part:'lamp',index});
    const expected = {[corner]:'major', ['lamp'+corner.toUpperCase()]:'minor'};
    assert.deepEqual(read(car), expected);
    assert.equal(root.hidden, false);
    assert.deepEqual(read(twin), {});
    assert.equal(root.hidden, true);
    assert.deepEqual(read(car), expected);
    assert.deepEqual(read(null), {});
    assert.equal(root.hidden, true);
    straighten(car);
  }
  damageCar({object:car,part:'lamp',index:4});
  assert.deepEqual(read(car), {stop:'minor'});
  const semi = add('semi');
  damageCar({object:semi,part:'tyre',index:7});
  assert.deepEqual(read(semi), {});
  assert.match(root.label, /návěsu, vážné/);
});

test('an in-place change from cracked to shattered glass updates the same windscreen', t => {
  const {add, read} = fixture(t);
  const car = add();
  car.speed = 13;
  strikeVehicle({species:'roe',heading:1,scale:1},car,{front:true,speed:13,offset:.12});
  assert.equal(read(car).windshield, 'minor');
  car.speed = 32;
  strikeVehicle({species:'stag',heading:1,scale:1},car,{front:true,speed:32,offset:.19});
  assert.equal(read(car).windshield, 'major');
  straighten(car);
  assert.deepEqual(read(car), {});
});

test('real side window hits stay on the correct side at each fracture stage', t => {
  const {add, read} = fixture(t);
  const car = add();
  for (const [sign, side] of [[-1,'leftGlass'],[1,'rightGlass']]) {
    for (let count = 1; count <= 3; count++) {
      const hit = traceCar(car,new Vector3(sign*3,1.14,-.3),new Vector3(-sign,0,0),30);
      assert.equal(hit.part, 'glass');
      damageCar({...hit,object:car});
      assert.deepEqual(read(car), {[side]:count < 3 ? 'minor' : 'major'});
    }
    straighten(car);
  }
});

test('pair labels collapse only matching severities, keeping both corners in the description', t => {
  const {read, rows, root} = fixture(t);
  const car = {crush:{bent:[.12,.12,0,0]}};
  read(car);
  assert.equal(rows[0].textContent,'Přední kola');
  assert.match(root.label, /Levé přední kolo.*Pravé přední kolo/);
  car.flatTyres = 2;
  read(car);
  assert.equal(rows[0].textContent,'Pravé přední kolo');
  assert.equal(rows[1].textContent,'Levé přední kolo');
});

test('a saved overall value alone cannot identify a dent or a specific failed wheel', t => {
  const {read, root} = fixture(t);
  const car = {damage:.016};
  assert.deepEqual(read(car), {});
  assert.equal(root.dataset.level, 'minor');
  assert.equal(root.hidden, false);
  car.damage = 1;
  assert.deepEqual(read(car), {});
  assert.equal(root.dataset.level, 'major');
  assert.match(root.label, /Bez pohonu/);
  car.damage = 0;
  read(car);
  assert.equal(root.hidden, true);
});
