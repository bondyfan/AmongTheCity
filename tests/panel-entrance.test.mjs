import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlan } from '../js/interiors.js';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { entranceTrim } = await import('../js/panel-fittings.js');
const { entranceLeaf } = await import('../js/panel-entry-leaf.js');

const slab = [[292.1,-2047.5],[368.9,-2060.3],[370.7,-2049.2],[294,-2036.5]];
const rect = (w, d) => [[0,0],[w,0],[w,d],[0,d]];
function plans() {
  return [[slab,7], [rect(21,19),12], [rect(15,10),4], [rect(17,8),5]].map(([o,lv]) =>
    buildingPlan({o,lv,t:'panel',h:lv*3.1+.5},[],[],217));
}
function capture() {
  const items = [];
  function at(x,y,z,w,h,d,col,style) {
    assert.ok([x,y,z,w,h,d,col].every(Number.isFinite));
    assert.ok(Math.min(w,h,d)>0);
    const item = {x,y,z,w,h,d,col,style};
    items.push(item);
    return item;
  }
  return {at,items};
}

test('Slab, tower, point and narrow portals keep enamel numbers off both jambs', () => {
  const types = new Set(), numbers = [];
  for (const p of plans()) {
    const floor = p.floors[0];
    types.add(p.block.type);
    for (const d of floor.doors.filter(d=>d.entry)) {
      const {at,items} = capture(), labels = [];
      entranceTrim(at,p.block,d.width,2.36,d,floor,labels);
      const sign = labels[0], dx = sign.u-d.u, dz = sign.v-d.v;
      const offset = dx*Math.cos(d.angle)+dz*Math.sin(d.angle);
      const depth = dx*Math.sin(d.angle)-dz*Math.cos(d.angle);
      assert.match(sign.text,/^[1-9][0-9]{2,}$/);
      // The near post projects further across the sign on a 1:2 approach.
      assert.ok(offset-sign.w/2 > d.width/2+.24+(.167-depth)*.5);
      assert.ok(offset+sign.w/2 < d.entry.len/2);
      assert.ok(sign.w/sign.h > 1.5);
      assert.ok(depth > .073);
      assert.ok(labels.length>=7);
      const treads = items.slice(0,2);
      assert.ok(treads.every(t=>t.y-t.h/2<-.3));
      assert.ok(Math.abs(treads[1].z+treads[1].d/2-1.19)<1e-6);
      if (p.block.type==='slab') numbers.push(sign.text);
      const far = capture();
      entranceTrim(far.at,p.block,d.width,2.36,d);
      assert.deepEqual(far.items.slice(0,4),items.slice(0,4));
      assert.ok(far.items.length<18);
    }
  }
  assert.equal(types.size,4);
  assert.deepEqual(numbers,['800','801','802']);
});

test('A three metre frontage fits the full plate and intercom', () => {
  const p = plans()[0], floor = p.floors[0], door = floor.doors.find(d=>d.entry);
  const {at,items} = capture(), labels = [];
  door.entry.len = door.width + 1;
  entranceTrim(at,p.block,door.width,2.36,door,floor,labels);
  for (const piece of items.filter(b=>b.y>1 && b.y<2 && b.z>0))
    assert.ok(Math.abs(piece.x)+piece.w/2 <= door.entry.len/2);
  assert.equal(labels[0].text,'800');
});

test('both pull mounts follow their own leaf, with room between grip and glazing', () => {
  const p = plans()[0], f = p.floors[0];
  const colours = new Set();
  for (const door of f.doors.filter(d=>d.entry || d.role==='vestibule')) {
    for (const side of [-1,1]) {
      const {at,items} = capture(), leaf = {};
      entranceLeaf(at,leaf,side,door.width/2,door.entry?2.34:2.08,p.block,door);
      assert.equal(leaf.reverseGrip.x,leaf.grip.x);
      assert.equal(leaf.reverseGrip.z,-leaf.grip.z);
      assert.equal(leaf.grip.style,'entryPull');
      assert.ok(leaf.grip.z-leaf.grip.d/2>.09);
      assert.ok(items.every(b=>Math.abs(b.x)+b.w/2<=door.width/4+.0001));
      if (door.entry) colours.add(items[0].col);
    }
  }
  assert.ok(colours.size>1);
});

test('street and occupied views keep the same exterior glass, address and reversible reach targets', async () => {
  const { Group } = await import('three');
  const { PanelHouse } = await import('../js/panel-house.js');
  const { fittings } = await import('../js/panel-fittings.js');
  const { entryMaterials } = await import('../js/panel-entry-materials.js');
  const plan = plans()[0], model = { plan, group: new Group() };
  const house = new PanelHouse(model, new Map(), true);
  try {
    const door = house.floor.doors.find(d => d.entry === plan.entrance);
    const signs = preview => fittings(plan, 0, false, preview).labels.filter(l => /^\d{3}$/.test(l.text));
    assert.deepEqual(signs('shell'), signs(null));
    assert.equal(signs('shell').length, 3);
    const leaves = () => house.solids.filter(b => b.target?.d === door);
    assert.equal(house.moving.meshes.entryGlass.material, entryMaterials.entryGlass);
    assert.ok(house.moving.meshes.glass.visible);
    house.show(0, true);
    for (const fraction of [0, .4, 1, .6, 0]) {
      house.moves.set(door, fraction);
      house.refresh();
      assert.equal(leaves().length, 2);
      for (const leaf of leaves()) {
        assert.equal(leaf.style, 'entryGlass');
        assert.equal(leaf.grip.yaw, leaf.yaw);
        assert.equal(leaf.reverseGrip.yaw, leaf.yaw);
        const dx = leaf.grip.x - leaf.reverseGrip.x, dz = leaf.grip.z - leaf.reverseGrip.z;
        assert.ok(Math.abs(dx * Math.sin(leaf.yaw) + dz * Math.cos(leaf.yaw) - .246) < 1e-6);
      }
    }
    const before = house.moving.meshes.entryPull.count;
    house.change(door).hp = 0;
    house.refresh();
    assert.equal(leaves().length, 0);
    assert.equal(before - house.moving.meshes.entryPull.count, 10);
  } finally {
    house.dispose();
  }
});
