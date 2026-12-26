// One local game page. Run under atc-heavy, with PLAYWRIGHT_MODULE pointing
// to playwright-core/index.mjs when it lives outside this project.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server = await createServer({
  server:{ host:'127.0.0.1', port:5469, hmr:false, watch:null },
  logLevel:'error',
  plugins:[{ name:'ignition-observe', transform(code, id) {
    // Read the gains already used for the real tyres, without changing the mix.
    if (id.endsWith('/js/audio.js')) return code + `
      window.rollingGain = () => Math.max(0, ...[rollA,rollD].flatMap(layer =>
        layer?.b.map(band => band?.g.gain.value ?? 0) ?? []));`;
  } }],
});
const errors = [];
let browser, page;
const wait = (fn, arg, timeout=25000) => page.waitForFunction(fn, arg, { timeout });
const press = key => page.keyboard.press(key);
const shot = async name => {
  if (process.env.CAPTURE_DIR) await page.screenshot({path:join(process.env.CAPTURE_DIR, name+'.jpg'), quality:92});
};
const state = async label => {
  const snapshot = await page.evaluate(()=>{
    const c = __atc.game.car;
    const audio = carAudioState();
    return { ignition:c?.ignition, speed:c?.speed, load:c?.driveLoad, brake:c?._serviceBrake,
      heading:c?.heading, x:c?.x, z:c?.z, rpm:audio.drivetrain?.rpm ?? 0,
      tyreGain:rollingGain(), fuel:c?._fuel, money:__atc.wallet.money(), fuelPaid:window.fuelPaid,
      hint:document.querySelector('#action-hint').innerText };
  });
  console.log(label, JSON.stringify(snapshot));
  return snapshot;
};
const running = () => wait(()=>__atc.game.car?.ignition==='running' && carAudioState().drivetrain?.rpm > 0);
const off = () => wait(()=>__atc.game.car?.ignition==='off' && !carAudioState().drivetrain);
const enter = async () => {
  // The station also has rental bicycles. Put the player at the loan car
  // before E so a closer bicycle cannot take the interaction.
  await page.evaluate(()=>{
    const { player, world, bikes } = __atc;
    for (const side of [-1,1]) {
      const x = loan.x + side*1.6*Math.cos(loan.heading);
      const z = loan.z - side*1.6*Math.sin(loan.heading);
      Object.assign(player.pos,{x,z});
      player.y = world.walkY(x,z);
      if (!bikes?.nearest()) return;
    }
    throw Error('Bikes at both doors');
  });
  await press('e');
  await wait(()=>__atc.game.car===loan && !__atc.player.boarding && !__atc.player.doorAnim);
};
const leave = async () => {
  await press('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
};
const move = async point => {
  await page.evaluate(async ({x,z,heading})=>{
    const {world, game, player} = __atc;
    await world.city.ensureTiles(x,z);
    world.terrain.ensure?.(x,z);
    Object.assign(game.car, {x,z,heading,y:world.heightAt(x,z),speed:0,steer:0,yaw:0,
      vGround:0,_lat:0,_vy:0,air:0,_grounded:false});
    Object.assign(player.pos,{x,z});
  }, point);
  await wait(()=>__atc.world.terrain.ready(__atc.game.car.x, __atc.game.car.z));
  await page.waitForTimeout(800);
};

try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome', headless:true });
  page = await browser.newPage({ viewport:{width:1280,height:780}, serviceWorkers:'block' });
  page.on('pageerror', e=>{ errors.push(e.message); console.error(e.stack?.slice(0,400)); });
  await page.route('**/*', route=>route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:.7,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded', timeout:90000});
  await page.locator('.atc-mode.free').click();
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await wait(()=>{
    const fatal = document.body.lastElementChild?.textContent;
    if (fatal?.startsWith('⚠ ')) throw Error(fatal);
    if (window.__atc?.game.mode !== 'play') return false;
    window.loan = __atc.parked.find(c=>c.kind==='octavia' && c.color===0x2061aa &&
      Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<50);
    return !!window.loan;
  },null,150000);
  await page.evaluate(async ()=>{
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.55); clock.overrideSky(.55);
    window.carAudioState = (await import('/js/caraudio.js')).carAudioState;
    window.pumps = await import('/js/pumps.js');
    window.fKeys = [];
    for (const type of ['keydown','keyup']) window.addEventListener(type, e=>{
      if (e.code==='KeyF') fKeys.push({type, trusted:e.isTrusted, repeat:e.repeat,
        ignition:__atc.game.car?.ignition, at:e.timeStamp});
    });
  });
  await enter();
  await off();
  await wait(()=>carAudioState().stage==='ready');
  await state('seated');
  await page.keyboard.down('f');
  await running();
  await page.keyboard.down('f');
  await page.keyboard.up('f');
  await wait(()=>document.querySelector('#action-hint').innerText.includes('vypnout motor'));
  await state('held through firing');
  await shot('01-running');
  await press('f');
  await off();
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  const stopped = await state('off with throttle');
  assert.equal(stopped.speed,0);
  assert.equal(stopped.load,0);
  await shot('02-off');
  await leave(); await enter(); await off();
  console.log('Re-entered cold');
  await press('f'); await running();
  await leave(); await enter(); await running();
  console.log('Re-entered running');
  await page.evaluate(()=>{
    const field = document.body.appendChild(document.createElement('input'));
    field.id = 'typing-test'; field.focus();
  });
  await press('f');
  assert.equal(await page.locator('#typing-test').inputValue(), 'f');
  await page.evaluate(()=>document.querySelector('#typing-test').remove());
  await press('m'); await wait(()=>__atc.worldMap.open);
  await press('f'); await press('m'); await wait(()=>!__atc.worldMap.open);
  await running();
  // The local run blocks remote streams. Turn the radio off for dashboard shots.
  await press('r');
  await wait(()=>document.querySelector('#radio').dataset.state==='off');

  const station = await page.evaluate(async ()=>{
    const {world,game} = __atc;
    const {x,z} = game.car;
    const dist = p=>Math.hypot(p.p[0]-x,p.p[1]-z);
    const pump = [...pumps.pumpList()].sort((a,b)=>dist(a)-dist(b))[0];
    const frame = pumps.frameOf(world.city,pump);
    const {pumpPrice} = await import('/js/prices.js');
    const price = pumpPrice(pump.n,__atc.fuel.fuelTypeOf(game.car.kind));
    return { name:pump.n, price, x:frame.x,z:frame.z,heading:Math.atan2(-frame.lx,-frame.lz) };
  });
  console.log('Forecourt', station);
  await move(station);
  await wait(()=>document.querySelector('#action-hint').innerText.includes('doplnění'));
  await page.evaluate(()=>{
    __atc.game.car._fuel = 20;
    __atc.wallet.setMoney(500);
    // The first fill also awards a bonus, so observe actual fuel charges separately.
    window.fuelPaid = 0;
    __atc.wallet.onChange((_, delta, label)=>{ if (label==='palivo') fuelPaid -= delta; });
  });
  await press('f'); await off();
  const tap = await state('tap off at pump');
  assert.equal(tap.fuelPaid,0);
  assert.equal(tap.fuel,20);
  await shot('03-pump-off');
  await page.evaluate(()=>{ __atc.game.car._fuel = 0; });
  await press('f'); await off();
  await wait(()=>document.querySelector('#action-hint').innerText.includes('Prázdná nádrž'));
  for (const expected of ['off','running']) {
    const before = await state('before filling');
    await page.keyboard.down('f');
    await wait(b=>fuelPaid > b.fuelPaid && __atc.game.car._fuel > b.fuel, before);
    await page.waitForTimeout(850);
    await page.keyboard.up('f');
    const after = await state('after filling');
    assert.equal(after.ignition, expected);
    assert.ok(after.fuel > before.fuel);
    assert.equal(after.fuelPaid - before.fuelPaid, Math.floor((after.fuel - before.fuel)*station.price));
    if (expected==='off') {
      await press('f'); await running();
      const start = await state('tap start at pump');
      assert.equal(start.fuel, after.fuel);
      assert.equal(start.fuelPaid, after.fuelPaid);
      await shot('04-pump-running');
    }
  }

  // An unobstructed stretch of the local runway for repeatable coast/brake inputs.
  await move({ x:-2100,z:1990,heading:-1.618 });
  await press('c'); await wait(()=>__atc.cam().cabin);
  await page.keyboard.down('w');
  await wait(()=>__atc.game.car.speed > 13 && rollingGain() > .001);
  const powered = await state('powered');
  await press('f'); await off();
  const coast = await state('power cut');
  await page.keyboard.down('d');
  await wait(()=>Math.abs(__atc.game.car.steer) > .02);
  await page.waitForTimeout(200);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  const turn = await state('coast and steer');
  assert.ok(coast.speed > powered.speed*.8 && coast.rpm===0 && coast.load===0);
  assert.ok(turn.speed > 0 && turn.speed < coast.speed && turn.tyreGain > .001);
  assert.ok(Math.abs(turn.heading - coast.heading) > .001);
  assert.equal(turn.fuel, coast.fuel);
  await wait(()=>{
    const hint = document.querySelector('#action-hint');
    return hint.innerText.includes('nastartovat') && hint.getBoundingClientRect().bottom < innerHeight*.35;
  });
  await shot('05-coasting');
  await page.keyboard.down('s');
  await wait(()=>__atc.game.car._serviceBrake > 0 && __atc.game.car.speed < 4);
  const braking = await state('braking');
  assert.ok(braking.brake > 0 && braking.ignition==='off');
  await wait(()=>Math.abs(__atc.game.car.speed)<.01);
  await page.keyboard.up('s');
  await press('f'); await running();
  await page.waitForTimeout(1600);
  const restart = await state('restarted');
  assert.ok(restart.rpm > 0);
  await shot('06-restart');
  await page.keyboard.down('w');
  await wait(()=>__atc.game.car.speed > 9);
  await press('f'); await off();
  await press('f'); await running();
  const moving = await state('restart while moving');
  assert.ok(moving.speed > 0 && moving.load > 0 && moving.tyreGain > 0);
  await page.keyboard.up('w');
  const keys = await page.evaluate(()=>fKeys);
  assert.ok(keys.length && keys.every(k=>k.trusted) && keys.some(k=>k.repeat));
  assert.deepEqual(errors,[]);
  console.log('PASS', JSON.stringify(keys));
} catch (error) {
  console.error(await page?.evaluate(()=>[document.body.innerText.slice(-600),window.__atc?.game?.car?.kind,
    window.__atc?.game?.car?.ignition, window.__atc?.player?.pos, window.fKeys?.slice(-4)]).catch(()=>null));
  await shot('error').catch(()=>{});
  throw error;
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
