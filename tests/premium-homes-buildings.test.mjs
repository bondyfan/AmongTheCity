import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { openFront } from './open-front.mjs';
import { catalog, matchesEntrance } from '../js/premium/homes/catalog.js';
import { WALK, INTERIOR } from '../js/config.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { buildingPlan, planToWorld, hasInterior } = await import('../js/interiors.js');
const { loadCity, chunkKey, pointInPolygon } = await import('../js/geo.js');
const { local } = await import('../js/panel-plan.js');
const { PanelHouse } = await import('../js/panel-house.js');
const { fittings } = await import('../js/panel-fittings.js');
const { BuildingModel } = await import('../js/destructible.js');
const { containsPlayer } = await import('../js/premium/homes/model.js');
const { initialLayout, makeSpace } = await import('../js/premium/decor/space.js');

test('All deeds lead from the actual CZ tile through open doors into the right home', async t => {
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(new URL('../public/' + url, import.meta.url))));
  const city = await loadCity('data/regions/cz/manifest.json');
  const hold = city.holdTiles(2300, -2200, 1);
  t.after(() => hold.release());
  await hold.ready;
  for (const home of catalog) await t.test(home.address, t => {
    const f = city.buildings.find(b => b._id === home.buildingId);
    assert.ok(f && hasInterior(f));
    const cell = city.chunkIndex.get(chunkKey(...f.o[0]));
    assert.ok(!cell.buildings.some(b => pointInPolygon(home.x, home.z, b.o)));
    assert.ok(!cell.water.some(w => w.o && pointInPolygon(home.x, home.z, w.o)));
    const p = buildingPlan(f, cell.roads, cell.buildings, 222);
    assert.ok(matchesEntrance(home, p.entrance), 'same street entrance');
    p.facades = false;
    const m = new BuildingModel(new Scene(), f, p, {}, { shellOnly:true });
    t.after(() => m.dispose());
    m.addShell();
    m.ensureInterior();
    const sim = {
      models: new Map([[p.id, m]]),
      modelAt: (x,z) => pointInPolygon(x,z,p.ring) ? m : null,
    };
    const player = { pos: { x:home.x, z:home.z }, y:p.floors[0].y, vy:0 };
    const inside = () => containsPlayer(sim, player, home);
    assert.equal(inside(), false);
    const walk = (x,z) => {
      const start = player.pos;
      const steps = Math.ceil(Math.hypot(start.x-x,start.z-z)/.055);
      for (let i=1; i<=steps; i++) {
        const q = { x:start.x+(x-start.x)*i/steps, z:start.z+(z-start.z)*i/steps };
        const before = { ...q };
        m.pushOut(q, WALK.radius, player.y+INTERIOR.stepUp, player.y+INTERIOR.headroom);
        assert.ok(Math.hypot(q.x-before.x,q.z-before.z)<.002,
          'blocked ' + JSON.stringify(local(p.fr,before.x,before.z)));
        const y = m.supportY(q.x,q.z,player.y+.55);
        if (Number.isFinite(y)) player.y = y;
        player.pos = q;
      }
    };
    if (!home.flat) {
      assert.equal(p.use, 'house');
      const e = p.entrance;
      openFront(m);
      walk(e.x-e.nx*1.1, e.z-e.nz*1.1);
      assert.equal(inside(), true);
      walk(home.x, home.z);
      assert.equal(inside(), false);
      return;
    }
    const house = m.house = new PanelHouse(m,new Map());
    house.show(0,true);
    const go = (u,v) => { const q = planToWorld(p.fr,u,v,{}); walk(q.x,q.z); };
    const use = (act='use', ticks=60) => {
      assert.ok(house.use(player, act));
      for (let i=0; i<ticks; i++) house.step(1/60,player,[]);
    };
    const door = p.floors[0].doors.find(d => d.entry === p.entrance);
    assert.ok(fittings(p,0).labels.some(label => label.text === String(home.plate)));
    assert.equal(house.near(player)?.d?.id, door.id);
    use();
    const vestibule = p.floors[0].doors.find(d => d.role === 'vestibule' && d.u===door.u);
    if (vestibule) {
      go(door.u,vestibule.v-.72);
      assert.equal(house.near(player)?.d?.id, vestibule.id);
      use();
    }
    // Narrow end-on entrances face along the hall instead of across it.
    const { middle, front, lifts } = p.block;
    const e = p.entrance;
    const lobby = local(p.fr,e.x-e.nx*2,e.z-e.nz*2);
    if (!vestibule) go(lobby.u,lobby.v);
    go(lobby.u,middle);
    assert.equal(inside(), false);
    const u = lifts[0].liftU;
    go(u,middle);
    go(u,front-1);
    assert.equal(house.near(player)?.d?.role,'lift');
    use();
    go(u,front+1);
    use(1,1);
    use('use',360);
    assert.equal(player.y,p.floors[home.floor].y);
    house.show(home.floor,true);
    go(u,middle);
    assert.equal(inside(), false);
    const unit = house.floor.units.find(a => a.door.id===home.flat);
    assert.equal(unit.door.num, home.number);
    const d = unit.door;
    go(d.u,middle);
    go(d.u,d.v-d.side*.74);
    house.viewYaw = p.fr.yaw + (d.side===1 ? 0 : Math.PI);
    assert.equal(house.near(player)?.d?.id,d.id);
    assert.equal(inside(), false);
    use();
    go(d.u,d.v+d.side*1.2);
    assert.equal(inside(), true);
    assert.equal(containsPlayer(sim,player,{...home,number:home.number+1}),false);
    assert.equal(containsPlayer(sim,{...player,y:p.y0},home),false);
    if (home.kind==='studio') {
      const {items} = initialLayout(makeSpace(m,home,home.floor));
      for (const type of ['bed','kitchen','wardrobe'])
        assert.ok(items.some(i=>i.type===type),type);
    }
    go(d.u,middle);
    assert.equal(inside(), false);
    go(u,middle);
    go(u,front+1);
    use(-1,1);
    use('use',360);
    house.show(0,true);
    assert.equal(player.y,p.floors[0].y);
    go(u,middle);
    go(lobby.u,middle);
    if (!vestibule) go(lobby.u,lobby.v);
    walk(home.x,home.z);
    assert.equal(inside(), false);
  });
});
