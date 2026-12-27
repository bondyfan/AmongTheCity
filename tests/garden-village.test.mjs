import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {loadCity}=await import('../js/geo.js');
const {Terrain}=await import('../js/terrain.js');
const {fetchGrid}=await import('../js/mapgrid.js');
const {GardenStream}=await import('../js/garden-stream.js');
const {updateGates}=await import('../js/garden-access.js');
const {gardenHouse}=await import('../js/garden-plan.js');
const {vicinity,alongRoad,near}=await import('../js/plot-site.js');
const {distance,mix}=await import('../js/garden-parcel.js');

test('Staré Hradiště, back-row access, a three-lot junction and the rural road towards Brozany',async t=>{
  // The actual streamed feature IDs, paved widths, pools and DMR ground.
  // Keep the manifest order: the IDs of the surveyed gardens depend on it.
  t.mock.method(globalThis,'fetch',async path=>{
    assert.match(path,/^data\/regions\/cz\//);
    return new Response(readFileSync(new URL('../public/'+path,import.meta.url)));
  });
  const city=await loadCity('data/regions/cz/manifest.json'), terrain=new Terrain(city.tile);
  await city.ensureTiles(1800,-4100);
  for (const z of [-1,-2]) {
    const grid=await fetchGrid(city.gridDir,'terrain',0,z,terrain.n);
    terrain.grids.set('0,'+z,new Int16Array(grid));
  }
  const world={city,terrain,scene:new Scene()};
  const gardens=world.gardens=new GardenStream(world,'cz');
  t.after(()=>gardens.dispose());
  const seen=new Set(),routes=new Map();
  for (const [x,z] of [[904,-3898],[1210,-3650],[1360,-3675],[1990,-4496],[2078,-5595],[1990,-4496]]) {
    const focus={x,z}, candidates=city.buildings
      .map(f=>[Math.hypot(f.o[0][0]-x,f.o[0][1]-z),f])
      .filter(([d,f])=>d<96 && gardenHouse(f))
      .sort((a,b)=>a[0]-b[0]);
    gardens.scan(candidates,{focus,models:new Map(),drawR:230,prefetch:true});
    for (let i=0;i<220 && (gardens.queue.length || gardens.refit.size);i++) gardens.step(focus,.016);
    assert.equal(gardens.queue.length+gardens.refit.size,0);
    const visited=new Set();
    gardens.forEachDogYard(focus,100,yard=>{
      assert.ok(!visited.has(yard.id));
      visited.add(yard.id);
      if (routes.has(yard.id)) assert.deepEqual(yard,routes.get(yard.id));
      routes.set(yard.id,yard);
    });
    if (x===904) {
      const {plan,gates}=gardens.live.get(141563914);
      assert.equal(plan.yard.id,'cz/garden/141563914');
      assert.deepEqual(gates.map(g=>g.kind),['drive','wicket']);
      assert.ok(gates[0].span>3.8 && gates[1].span>2.6);
      for (const [i,b] of plan.poly.entries()) {
        const a=plan.poly.at(i-1),n=Math.ceil(distance(a,b)/.08);
        for (let k=0;k<=n;k++)
          assert.ok(gardens.contacts.collide(mix(a,b,k/n),.13),'continuous solid ring at '+i+'/'+k);
      }
      assert.equal(gardens.parkingTest()(896,-3896,Math.PI/2),false,'loan car across two panels');
    }
    const peds=[];
    gardens.access={player:focus,peds:{peds}};
    for (const {gates} of gardens.gated) for (const gate of gates) {
      const {x,z,y}=gate;
      assert.equal(gate.travel,0);
      assert.ok(gardens.contacts.collide({x,z},.05),'closed gate');
      peds.push({x,z,y});
    }
    // Let pedestrians request access at all thresholds, including the
    // neighbourhood outside the current player's interaction radius.
    for (const player of peds) {
      gardens.access.player=player;
      for (let k=0;k<12;k++) updateGates(gardens,.1);
    }
    const panels=[];
    for (const [id,{plan:p,parts}] of gardens.live) {
      if (!p.closed) continue;
      seen.add(id);
      const d=p.door;
      const depth=Math.max(1.3,...p.poly.map(q=>(q.x-d.x)*p.nx+(q.z-d.z)*p.nz+.2));
      for(let s=0;s<=depth;s+=.1) {
        const q={x:d.x+p.nx*s,z:d.z+p.nz*s};
        assert.ok(!gardens.contacts.collide(q,.41),'door '+id);
      }
      for(const g of p.openings) {
        const q=mix(g.a,g.b,.5);
        assert.ok(!gardens.contacts.collide(q,g.kind==='drive'?1.06:.42),'gate '+id);
      }
      const site=vicinity(city,d.x,d.z,54);
      const roads=[...site.roads].filter(r=>r.p && !r.br && !r.tun && near(r,d.x,d.z,51));
      for(const {a,b,kind} of parts) {
        if (kind==='pier') continue;
        const steps=Math.ceil(distance(a,b)/.15);
        for(let i=0;i<=steps;i++) {
          const q=mix(a,b,i/steps);
          assert.ok(!roads.some(r=>alongRoad(r,q.x,q.z)?.gap<.1),'road '+id);
        }
        // No coincident panels, including the short cap at a three-way join.
        for (const other of panels) {
          if (other.id===id || Math.abs(a.x-other.a.x)>6 || Math.abs(a.z-other.a.z)>6) continue;
          assert.ok(distance(a,other.b)>.06 || distance(b,other.a)>.06,'shared '+id);
        }
        panels.push({id,a,b});
      }
    }
    peds.length=0;
    gardens.access.player={x:0,z:0};
    for (let k=0;k<24;k++) updateGates(gardens,.1);
    gardens.access=null;
  }
  assert.ok(seen.size>25 && routes.size>=3);
  for (const id of [141558827,141563395,141563400,141563598,112198013,112198014,112198015,112198016])
    assert.ok(seen.has(id),'closed lot '+id);
});
