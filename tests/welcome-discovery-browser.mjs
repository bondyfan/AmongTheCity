// One local, anonymous game. Run with atc-heavy, optionally setting
// PLAYWRIGHT_MODULE and CAPTURE_DIR. No account, race or external requests.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir } = process.env;
const mode = process.argv[2] || 'pass';
assert.ok(['pass','drive','ignore','baseline'].includes(mode));
const errors = [];
let server, browser, page;
const wait = (fn, arg, timeout = 25000) => page.waitForFunction(fn, arg, { timeout });
const shot = async name => {
  if (dir) await page.screenshot({path:dir+'/'+mode+'-'+name+'.jpg', quality:93});
};
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5483,hmr:false,watch:null},logLevel:'error',
    plugins:mode==='baseline' ? [{name:'baseline',transform(code,id) {
      if (id.endsWith('/js/welcome/discovery/index.js')) return 'export function mount(){return {}}';
    }}] : []});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block', viewport:{width:1280,height:780}});
  page.on('pageerror', err => { errors.push(err.message); console.error(err.stack?.slice(0,320)); });
  page.on('console', e => { if (e.text().includes('[welcome')) console.log(e.text().slice(0,400)); });
  await page.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'low',mouseLook:false,
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  await page.getByRole('button',{name:'Začít v Pardubicích',exact:true}).click();
  await wait(()=>!!document.querySelector('.welcome-film'),null,150000);
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device));
  await page.evaluate(async () => {
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.55);
    clock.overrideSky(.55);
    const {Fall} = await import('/js/fall.js');
    const step = Fall.prototype.step;
    window.samples = [];
    Fall.prototype.step = function(dt) {
      const done = step.call(this,dt), {head,hips} = this.byName;
      if (Math.hypot(hips.p.x-20.9,hips.p.z+115.55)<3)
        samples.push({t:this.time,y:head.p.y-__atc.world.terrain.heightAt(head.p.x,head.p.z)-.196,done});
      return done;
    };
    window.w = __atc.career.welcome();
    window.item = name => __atc.scene.getObjectByName('welcome-'+name);
    window.report = () => ({
      phase:w.phase,elapsed:w.elapsed,seen:w.discovery.seen,
      player:__atc.player.pos,ball:item('football')?.position,keeper:item('keeper')?.position,
      flash:item('indicators')?.visible,low:Math.min(...samples.map(s=>s.y)),samples:samples.length,
      cinema:document.body.classList.contains('story-cinema'),hint:document.querySelector('#action-hint').innerText
    });
    window.times = [];
  });
  if (!process.argv.includes('--film')) await page.keyboard.press('Escape');
  await wait(()=>w.phase==='explore',null,60000);
  const until = elapsed=>wait(t=>{
    if (w.elapsed>=.5 && w.elapsed<=4.85) times.push(performance.now());
    return w.elapsed>=t;
  },elapsed);
  await until(2.8);
  await shot('offer');
  console.log('Offer',await page.evaluate(()=>report()));
  assert.equal(await page.evaluate(()=>!!item('football')),mode!=='baseline');
  await until(5.1);
  console.log('Timings',await page.evaluate(()=>{
    const dt = times.slice(1).map((t,i)=>t-times[i]).filter(d=>d>0).sort((a,b)=>a-b);
    return {frames:dt.length,ms50:dt[Math.floor(.5*dt.length)],ms95:dt[Math.floor(.95*dt.length)],
      fps:1000*dt.length/dt.reduce((a,b)=>a+b,0)};
  }));
  await shot('car');
  if (mode==='pass') {
    await page.keyboard.down('w');
    await page.keyboard.down('d');
    try {
      // The follow camera turns with the first diagonal step.
      await wait(()=>__atc.player.pos.x<24.26,null,4000);
      await page.keyboard.up('d');
      await wait(()=>item('football')?.position.x<22.46 || __atc.player.pos.x<22.1,null,6000);
    } finally {
      await page.keyboard.up('w');
      await page.keyboard.up('d');
    }
    console.log('Pass',await page.evaluate(()=>report()));
    await wait(()=>samples.some(s=>s.y<.26),null,6000);
    await shot('fall');
    await wait(()=>samples.some(s=>s.done),null,6500);
    assert.ok(await page.evaluate(()=>samples.every(s=>s.y>.075)));
    await page.waitForTimeout(2450);
    await shot('recovery');
  }
  if (mode==='drive') {
    await page.keyboard.press('e');
    await wait(()=>__atc.game.car?.kind==='golf4' && __atc.game.car.color===0x2061aa &&
      !__atc.player.boarding && !__atc.player.doorAnim);
    await shot('boarding');
    await page.keyboard.press('f',{delay:700});
    await wait(()=>__atc.game.car.ignition==='running');
    await page.keyboard.down('w');
    await wait(()=>Math.abs(__atc.game.car.speed)>1);
    await page.keyboard.up('w');
  }
  await wait(()=>!item('discovery'),null,30000);
  console.log('Exit',await page.evaluate(()=>report()));
  assert.equal(await page.evaluate(()=>!!item('indicators') || !!item('football') || !!item('keeper')),false);
  if (mode==='ignore') {
    assert.equal(await page.evaluate(()=>samples.length),0);
    // Jump over quiet exploration only after real-time retirement.
    await page.evaluate(async ()=>{
      const {OFFER_AT} = await import('/js/welcome/kuba/trip.js');
      w.elapsed = OFFER_AT-.5;
    });
    await page.locator('.kb-banner').waitFor({timeout:5000});
    await shot('call');
    await page.keyboard.press('p');
    await page.locator('.kb-line').waitFor({timeout:5000});
    await page.locator('.kb-line .kb-yes').click();
    await wait(()=>w.phase==='kuba');
    console.log('Call',await page.evaluate(()=>report()));
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  if (page) {
    console.log(await page.evaluate(()=>window.report?.() ?? document.body.innerText.slice(-300)).catch(()=>{}));
    await shot('error').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
