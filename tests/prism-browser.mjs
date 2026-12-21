// Explicit local test. No production service, player account or save is used.
import { createServer } from 'vite';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { playPrism } from './prism-game.mjs';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output=process.env.PRISM_OUT || mkdtempSync(join(tmpdir(),'atc-prism-'));
mkdirSync(output,{recursive:true});
console.log('Output',output);
const server=await createServer({plugins:[{name:'local-prism',enforce:'pre',load(id){
  if(id.endsWith('/server-config.js')) return "export const SERVER_URL=''";
}}],server:{host:'127.0.0.1',port:5284,hmr:false,watch:null}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  const p=await browser.newPage({viewport:{width:1366,height:824}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.on('console',m=>{
    if(m.type()!=='error') return;
    console.error(m.location().url.slice(0,160),m.text().slice(0,450));
    if(/WebGL|shader/i.test(m.text())) errors.push(m.text().slice(0,200));
  });
  p.setDefaultTimeout(480000);
  await p.addInitScript(()=>localStorage.setItem('atc-settings',JSON.stringify({
    preset:'low',mouseLook:false,volume:.7,weather:'clear',season:'summer',v:2
  })));
  await p.goto(server.resolvedUrls.local[0]+'?devmode',{waitUntil:'domcontentloaded'});
  await p.locator('.atc-mode.free').click();
  await p.locator('.atc-cities input').check();
  await p.getByRole('button',{name:'Pardubice',exact:true}).click();
  console.log('Pardubice');
  p.on('response',r=>{if(/prism.json|paper_exchange/.test(r.url()))console.log('asset',r.status(),r.url());});
  await p.waitForFunction(()=>window.__atc?.game.mode==='play' && !!__atc.traders?.index,null,{polling:1000,timeout:540000});
  console.log('play');
  await p.evaluate(async()=>{
    const wc=await import('/js/worldclock.js');
    wc.overrideTod(13/24);wc.overrideSky(13/24);
  });
  if(process.env.PRISM_LEVELS) {
    const {checkLevels}=await import('./prism-levels.mjs');
    try { await checkLevels(p,output); }
    catch(e){await p.screenshot({path:join(output,'error.jpg'),timeout:6000}).catch(()=>{});throw e;}
  } else for(const small of [false,true]) await playPrism(p,output,small);
  if(process.env.PRISM_REALTIME) await natural(p);
  assert.deepEqual(errors,[]);
  console.log('OK');
} finally {
  await browser?.close();
  await server.close();
}

async function natural(p) {
  // Leave the actual 90 s wall clock running for this pass.
  await p.evaluate(()=>{
    const S=__atc.traders;
    S.step(.01);goToTrader();S.step(.01);
    tap('KeyE');
    if(!S.panel.isOpen) throw Error('E failed');
    S.panel.body.querySelector('button').click();
    tap('KeyI');
    document.querySelector('.atc-pn-back.atc-open .atc-pn-body button').click();
    if(!S.pocket.active) throw Error('item not used');
    window.age=()=>performance.now()/1000-S.pocket.started;
  });
  const samples=[];
  for(const t of [1,5,11,30,65,75,82,88,90]){
    await p.waitForFunction(t=>t===90?!__atc.traders.pocket.active:age()>=t,t);
    const sample=await p.evaluate(()=>{
      const {vision,pocket}=__atc.traders;
      return {elapsed:pocket.active?age():null,active:pocket.active,
        power:vision.uniforms?.power.value??0,variants:vision.materials?.variants.size??0};
    });
    samples.push(sample);
    console.log(t,sample);
    await p.screenshot({path:join(output,'t'+t+'.jpg'),quality:90});
  }
  writeFileSync(join(output,'timeline.json'),JSON.stringify(samples,null,2));
  assert.ok(samples[0].power<samples[1].power && samples[1].power<samples[2].power);
  assert.equal(samples[3].power,1);
  assert.ok(samples.slice(5).every((s,i)=>s.power<samples[i+4].power));
  assert.ok(samples[3].variants>0);
  assert.ok(!samples.at(-1).variants && !samples.at(-1).active);
}
