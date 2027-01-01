// One temporary guest. ATC_PUBLIC_CHECK pins the same check to a Pages release.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
if(!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const {ATC_PUBLIC_CHECK:release,CAPTURE_DIR:dir}=process.env;
const touch=process.argv.includes('--touch'), modal=process.argv.includes('--modal');
const stage=modal?'.atc-cr-stage canvas':'.fp-stage canvas';
let server,browser,page;
const errors=[];
const click=locator=>touch?locator.tap():locator.click();
const button=name=>page.getByRole('button',{name,exact:true});
async function gallery(name) {
  await page.waitForFunction(()=>{
    const tiles=[...document.querySelectorAll('.atc-cr-opt,.atc-cr-frank span')];
    return tiles.length>0&&tiles.every(el=>el.style.backgroundImage.includes('data:image/'));
  },null,{timeout:70000});
  const result=await page.evaluate(async selector=>{
    const canvas=document.querySelector(selector);
    const device=canvas.getContext('webgpu')?.getConfiguration()?.device;
    if(canvas.dataset.api!=='webgpu'||!(device instanceof GPUDevice))throw Error('WebGPU not active');
    const parts=[...document.querySelectorAll('.atc-cr-opt,.atc-cr-frank span')];
    const coverage=[];
    for(const node of parts) {
      const im=new Image();
      im.src=node.style.backgroundImage.split('"')[1];
      await im.decode();
      const c=document.createElement('canvas');
      c.width=im.width;c.height=im.height;
      const ctx=c.getContext('2d');
      ctx.drawImage(im,0,0);
      // A face fills the upper centre of the image. A whole figure only
      // covers a narrow strip at the same height, even with large hair.
      const pixels=ctx.getImageData(0,Math.floor(c.height*.30),c.width,Math.floor(c.height*.26)).data;
      let solid=0;
      for(let j=3;j<pixels.length;j+=4) if(pixels[j]>128) solid++;
      coverage.push(Math.round(400*solid/pixels.length));
    }
    return {gpu:device.adapterInfo.vendor,framing:canvas.dataset.framing,body:canvas.dataset.body,coverage};
  },stage);
  console.log(name,JSON.stringify(result));
  if(dir)await page.screenshot({path:join(dir,name+'.jpg'),quality:92});
  assert.equal(result.framing,'body');
  assert.ok(result.coverage.every(n=>n>36),'Face expected in every thumbnail');
}
try {
  assert.ok(!modal||!release);
  if(dir)await mkdir(dir,{recursive:true});
  if(!release){
    server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
    await server.listen();
  }
  const base=release?'https://amongthecity.com/':server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:touch?{width:844,height:390}:{width:1366,height:800},
    hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(/GPUValidation|Invalid ShaderModule|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,150));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if(u.startsWith(base+'account/'))return route.fulfill({json:{}});
    if(!u.startsWith(base)||!['HEAD','GET'].includes(req.method())||/\/assets\/(music|radio|club-music)\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(()=>localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,volume:0,chatVoice:false})));
  await page.goto(base+(modal?'dev/creator.html?modal=1':'hra'),{waitUntil:'domcontentloaded',timeout:85000});
  if(release)assert.equal(await page.locator('meta[name=atc-release]').getAttribute('content'),release);
  if(!modal)await page.locator('.atc-welcome:enabled').click({timeout:115000});
  await page.locator(stage+'[data-api=webgpu]').waitFor({timeout:90000});
  assert.ok(await page.locator(stage).evaluate(c=>c.getContext('webgpu').getConfiguration().device instanceof GPUDevice));
  if(!modal){
    await click(button('Nová postava'));
    await page.locator('.fp-name input').fill('Petr Dvořák');
    await click(button('Vybrat vzhled'));
  }
  await gallery('men');
  const target=page.locator('.atc-cr-opt:not(.atc-cr-locked):not([aria-pressed=true])').first();
  const id=(await target.getAttribute('data-field')).slice(4);
  await click(target);
  await page.waitForFunction(({stage,id})=>document.querySelector(stage)?.dataset.body===id,{stage,id});
  await gallery('selected');
  await click(button('Žena'));
  await gallery('women');
  await click(button('Další postavy'));
  await gallery('next');
  await click(button('Muž'));
  await gallery('back');
  if(modal){
    const seen=new Set();
    for(const gender of ['Muž','Žena']){
      await click(button(gender));
      const pages=Number((await page.locator('.atc-cr-pager span').first().textContent()).split('/')[1]);
      for(let i=0;i<pages;i++){
        if(i)await click(button('Další postavy'));
        await gallery((gender==='Muž'?'m':'f')+(i+1));
        for(const id of await page.locator('.atc-cr-opt').evaluateAll(nodes=>nodes.map(el=>el.dataset.field)))seen.add(id);
      }
    }
    assert.equal(seen.size,120);
    console.log('Verified unique identities',seen.size);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS WebGPU portraits, selection, full preview and paging',release||'local');
} catch(error) {
  console.error(errors.slice(-4));
  throw error;
} finally {
  try{await browser?.close();}finally{await server?.close();}
}
