// Temporary local guest. Start at the last street in mission 7 and simulate
// a finished 7B. The controller, E interactions, clips and return are real.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { city } from '../js/heist-route.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server, browser, page;
const errors = [], frames = [];
const wait = (fn,arg,timeout=42000) => page.waitForFunction(fn,arg,{timeout});
const line = words => wait(s=>document.querySelector('.kb-subtitle')?.textContent.includes(s),words);
const key = () => page.keyboard.press('e');
const check = () => page.evaluate(() => {
  const device = document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  if (window.__atc?.graphicsApi !== 'webgpu' || !(device instanceof GPUDevice)) throw Error('WebGPU inactive');
  return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
});
async function shot(name) {
  await check();
  console.log(name);
  if (process.env.ATC_GARAGE_FRAMES) {
    await page.waitForTimeout(250);
    const frame = await page.screenshot({type:'jpeg',quality:76,timeout:14000});
    frames.push('@frame '+name+' '+frame.toString('base64'));
  }
}
try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'m7-street',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.card7=()=>welcome?.campaign()?.continuation;';
      if (id.endsWith('/js/welcome/story/m7/index.js'))
        return "export { start } from './return.js'; export { garageVisit as mount } from './garage.js';";
      if (id.endsWith('/js/audio.js')) return code.replace('started?.(ctx, buffer.duration);',
        "if(name.startsWith('dubina/m7/') || name.startsWith('story/')) window.clips.push(name); started?.(ctx, buffer.duration);");
    }}]});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:960,height:540}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (/GPUValidationError|Invalid ShaderModule|\[welcome\]|\[M7\]/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(pos=>{
    window.clips = [];
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:.45,mouseLook:false,chatter:false,chatVoice:true}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      pos,look:'1-f04-f04',freeCharacter:{name:'Test garáže',initial:true},
      welcome:{v:1,revision:'seven',phase:'life',kuba:{outcome:'delivered',paid:true},
        next:{won:true,completed:true,transfer:'done',story:{through:6}}}}));
  },{...city.garage,z:city.door.z-1.6});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:110000});
  await page.locator('.atc-welcome:enabled').click({timeout:110000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  const profile = page.getByRole('button',{name:'Test garáže',exact:true});
  if (await profile.isVisible()) await profile.click();
  await page.locator('.fp-go:visible').or(page.getByRole('button',{name:'Pokračovat, kde jsem skončil'})).first().click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcomeReady() && __atc.player.grounded,null,180000);
  console.log('GPU',await check());
  assert.equal(await page.evaluate(()=>{
    if (__atc.net) throw Error('Offline guest expected');
    window.ownAvatar = __atc.player.mesh;
    return card7().select(7);
  }),true);
  await wait(()=>card7().hint?.includes('Zaklepej'));
  await shot('door');
  assert.equal(await page.locator('#action-hint').isVisible(),false);
  await key();
  await line('poznáváš');
  await shot('photo');
  assert.equal(await page.locator('#atc-gear').isVisible(),false);
  assert.equal(await page.locator('#hud > .atc-fullscreen').isVisible(),false);
  await line('Chlapi tři');
  await shot('vasek');
  await wait(()=>card7().hint?.includes('Prohlédni si fotku'));
  await key();
  await line('štítky znám');
  await shot('tag');
  await line('jak to celý začalo');
  await shot('origin');
  await wait(()=>!!document.querySelector('.m7-kolin'));
  await page.waitForTimeout(800);
  await shot('roller');
  await wait(()=>document.querySelector('.m7-kolin strong')?.parentNode.style.opacity==='1');
  await shot('kolin');
  await wait(()=>card7()?.past?.required && !card7().number);
  assert.equal(await page.evaluate(()=>{
    if (card7().available(8) || card7().available('garage')) return false;
    __atc.career.kubaCampaign().next.past=2;
    return card7().select('garage');
  }),true);
  await wait(()=>card7().hint?.includes('Zaklepej'));
  await key();
  await line('žlutejch štítkách');
  await shot('return');
  await line('chlap s tím kufříkem');
  await shot('buyer');
  await line('musíme najít');
  await shot('findhim');
  await wait(()=>card7()?.past?.returned && !card7().number);
  assert.ok(await page.evaluate(()=>card7().available(8) && card7().available('garage') &&
    __atc.wallet.money()===2500 && __atc.player.mesh===ownAvatar && !document.querySelector('.m7-kolin')));
  assert.equal(await page.locator('#atc-gear').isVisible(),true);
  const clips = await page.evaluate(()=>window.clips);
  console.log('Played',clips);
  assert.deepEqual(clips.filter(s=>s.startsWith('dubina/m7/') || ['story/garage-door','story/phone-ring'].includes(s)),[
    ...['case','three','herken','wherefrom','together','trouble','origin'].map(id=>'dubina/m7/'+id),
    'story/garage-door','story/phone-ring',
    ...['villa','tags','buyer','findhim'].map(id=>'dubina/m7/'+id),
  ]);
  assert.deepEqual(errors,[]);
  console.log('Garage, Kolín, post-7B return, avatar and unlock passed');
} catch (error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed()) console.error(await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,hint:window.card7?.()?.hint,pos:window.__atc?.player?.pos,
    line:document.querySelector('.kb-subtitle')?.textContent, clips:window.clips,
    actions:[...document.querySelectorAll('button')].filter(e=>e.offsetWidth).map(e=>e.textContent.trim().slice(0,40)).slice(0,6),
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  for (const frame of frames) console.log(frame);
}
