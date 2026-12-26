// One local page. Exercise the normal city loop, projectile, demolition,
// Vite layer discovery and repair. Only a disposable profile sees this save.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const files = ['flames','smoke','fire-service','police-scene','medical']
  .map(name => './'+name+'.js').filter(file => existsSync(new URL('../js/incidents/'+file,import.meta.url)));
const errors = [];
let server, browser, page;

async function gpu() {
  const api = await page.evaluate(() => {
    const canvas = document.getElementById('atc-webgpu');
    return canvas?.width && canvas.height && canvas.getClientRects().length && window.__atc?.graphicsApi;
  });
  assert.equal(api, 'webgpu');
}

async function sample() {
  await gpu();
  const state = await page.evaluate(() => {
    const { world, scene, graphicsApi, interiors, police, ambulance, player } = __atc;
    const { active, layers } = world.incidents;
    const f = active[0];
    const model = f && interiors.models.get(f.buildingId);
    const nodes = scene.children.filter(n => n.name && /fire|HZS|polic|ambul|medic|tape/i.test(n.name));
    return { api:graphicsApi, layers, count:active.length, fire:f && { ...f },
      models:nodes.map(n=>n.name), flames:!!scene.getObjectByName('Building flames')?.visible,
      smoke:scene.getObjectByName('Fire smoke and steam')?.geometry.instanceCount ?? 0,
      water:scene.getObjectByName('HZS stream')?.count ?? 0,
      engine:scene.getObjectByName('HZS')?.userData.phase, patrol:police?._pool.filter(u=>u.cordon).length,
      medical:[...ambulance.calls.jobs].filter(job=>job.incidentId).length, position:[player.pos.x,player.y,player.pos.z],
      blast:world.hitLog.at(-1),
      hits:model?.hits, rubble:model?._rubble?.count, debris:interiors.debris.mesh.count };
  });
  console.log(JSON.stringify(state));
  assert.deepEqual(state.layers.sort(), [...files].sort());
  return state;
}

try {
  server = await createServer({ server:{ host:'127.0.0.1', port:5477, hmr:false, watch:null }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport:{width:1120,height:660},serviceWorkers:'block'});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,500)); });
  page.on('console', m => {
    if (/\[incidents\]|WebGPU:|Invalid ShaderModule|WGSL/.test(m.text())) {
      console.error(m.text().slice(0,400));
      errors.push(m.text().slice(0,250));
    }
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u === url+'account/profile') return r.fulfill({ json:{} });
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:611.5,z:-198,h:-Math.PI/2}}));
    localStorage.setItem('atc-look-free','1-m06-m06');
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.atc-mode.free:enabled').click({timeout:90000});
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await page.waitForFunction(() => window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    document.getElementById('atc-webgpu')?.getClientRects().length && !document.getElementById('enter-overlay'),
    null,{timeout:150000});
  await gpu();
  await page.evaluate(() => __atc.world.incidents.ready);
  assert.equal((await sample()).count, 0);

  // Find a street-facing house in the streamed neighbourhood. Launch from
  // the player through the real on-foot launcher and let the game step it.
  const withWalker = !!process.env.INCIDENT_WALKER;
  if (withWalker) await page.waitForFunction(() => __atc.graphicsApi==='webgpu' &&
    __atc.peds.peds.some(p=>p.state==='walk' && !p.free && !p.medic));
  const seekAccess = !!process.env.INCIDENT_ACCESS && files.includes('./fire-service.js');
  const aim = await page.evaluate(async ({withWalker,seekAccess}) => {
    const { player, world, weapons, input, cam, vehicles, peds, traffic, camera } = __atc;
    const {setSoloTime} = await import('/js/worldclock.js');
    setSoloTime(.56);
    const {x,z} = player.pos, y = player.y + 1.65;
    const cars = Array.from(vehicles.cars);
    const candidates = [];
    const span = seekAccess ? 96 : 16, range = seekAccess ? 50 : 32;
    for (let i=-span; i<=span; i++) {
      const yaw = -Math.PI/2+i*Math.PI/96, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      const p = weapons._trace(x,y,z,x+dx*range,y+.1*range,z+dz*range,{cars},null,true);
      if (!p) continue;
      const d = Math.hypot(p.x-x,p.z-z);
      const [target] = world._blastTargets(p.x,p.y,p.z,.25);
      if (target && d>18 && target[1].h>5) candidates.push({yaw,d,dx,dz,building:target[1]._id,p});
    }
    candidates.sort((a,b) => b.dx-a.dx);
    if (!candidates.length) throw Error('No visible destructible wall at spawn');
    let target = candidates[0], clear = false;
    // Choose a reachable facade, without clearing cars, altering the road
    // graph, moving the player or injecting any emergency vehicles.
    if (seekAccess) {
      const {responseRoute,occupied} = await import('/js/incidents/fire-service-route.js');
      const {deployment} = await import('/js/incidents/fire-service-crew.js');
      const ctx = {world,camera,player,traffic,vehicles,peds};
      const seen = new Set();
      for (const candidate of candidates) {
        const {p,building} = candidate, key = [Math.round(p.x/4),Math.round(p.z/4)].join();
        if (seen.has(key)) continue;
        seen.add(key);
        const site = {...p,buildingId:building,groundY:world.walkY(p.x,p.z),radius:7.315};
        const route = responseRoute(ctx,site,[site],[],new Set(),s=>deployment(ctx,s,site));
        if (!route) continue;
        target = candidate;
        if (!route.path.some(s=>occupied(ctx,s,[]))) { clear = true; break; }
      }
    }
    const {yaw,dx,dz,building,d} = target;
    const sens = input.locked ? .0026 : .004;
    input.dragX = (cam().camYaw-yaw)/sens;
    input.dragY = (-.11-cam().camPitch)/sens;
    // Controlled casualty scenario only. Hold one actual local walker on
    // the opposite pavement until the game applies the blast itself.
    if (withWalker) {
      const p = peds.peds.find(p=>p.state==='walk' && !p.free && !p.medic);
      if (!peds.hold(p,true)) throw Error('Walker unavailable');
      p.x = x+dx*(d-5);
      p.z = z+dz*(d-5)+2;
      p.mesh.position.set(p.x,peds.groundAt(p.x,p.z),p.z);
    }
    const len = Math.hypot(1,.1);
    if (!weapons.launch({x,y,z},{x:dx/len,y:.1/len,z:dz/len})) throw Error('Launcher busy');
    return {building,d,x,y,z,yaw,clear};
  },{withWalker,seekAccess});
  console.log('Launch',aim);
  await page.waitForFunction(() => __atc.graphicsApi==='webgpu' && !__atc.weapons.live.length);
  const burst = await sample();
  assert.ok(burst.rubble > 0 && burst.debris > 0 && burst.hits === 1);
  assert.equal(burst.fire.buildingId,aim.building);
  if (withWalker) assert.ok(burst.medical > 0);
  if (process.env.INCIDENT_ROUTE && files.includes('./fire-service.js')) {
    console.log('Route probes',await page.evaluate(async () => {
      const {world,camera,player,traffic,vehicles} = __atc;
      const {responseRoute} = await import('/js/incidents/fire-service-route.js');
      const {deployment} = await import('/js/incidents/fire-service-crew.js');
      const [f] = world.incidents.active;
      const ctx = {world,camera,player,traffic,vehicles};
      const empty = {...ctx, vehicles:{cars:[]}, traffic:{edgesNear:traffic.edgesNear.bind(traffic)}};
      function route(host, site) {
        let stops = 0;
        const path = responseRoute(host,site,[site],[],new Set(), p => {
          stops++;
          return deployment(host,p,site);
        })?.path;
        return {stops,approach:path?.at(-1)?.s};
      }
      return {live:route(ctx,f), emptyStreet:route(empty,f), smaller:route(ctx,{...f,radius:5})};
    }));
  }
  await page.waitForFunction(() => __atc.graphicsApi==='webgpu' && __atc.world.incidents.active[0]?.age>4);
  const burn = await sample();
  assert.equal(burn.fire.phase,'burn');
  assert.equal(burn.fire.id,burst.fire.id);
  if (files.includes('./flames.js')) assert.ok(burn.flames);
  if (files.includes('./smoke.js')) assert.ok(burn.smoke > 0);
  if (process.env.INCIDENT_SHOT) await page.screenshot({path:process.env.INCIDENT_SHOT});
  if (process.env.RESPONSE_SECONDS) {
    await page.waitForFunction(seconds => {
      const f = __atc.world.incidents.active[0];
      return __atc.graphicsApi==='webgpu' && f && (f.wetness > .03 || f.age >= seconds);
    },Number(process.env.RESPONSE_SECONDS),{timeout:150000});
    const response = await sample();
    if (response.fire.wetness > 0) {
      assert.ok(response.fire.intensity < burn.fire.intensity);
      if (process.env.INCIDENT_WATER_SHOT) await page.screenshot({path:process.env.INCIDENT_WATER_SHOT});
      await page.waitForFunction(() => __atc.graphicsApi==='webgpu' &&
        __atc.world.incidents.active[0]?.phase==='smoulder',null,{timeout:60000});
      const cooled = await sample();
      assert.equal(cooled.fire.intensity,0);
      assert.ok(!cooled.flames);
    }
  }
  await gpu();
  await page.evaluate(() => {
    const {interiors,world} = __atc;
    interiors.rebuild(world.incidents.active[0].buildingId);
  });
  await page.waitForFunction(() => __atc.graphicsApi==='webgpu' && !__atc.scene.getObjectByName('Building fire'));
  assert.equal((await sample()).count,0);
  await page.evaluate(() => __atc.world.incidents.reset());
  await page.waitForFunction(() => __atc.graphicsApi==='webgpu' && !__atc.scene.getObjectByName('Fire smoke and steam'));
  assert.deepEqual(errors,[]);
  console.log('Passed WebGPU integration');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
