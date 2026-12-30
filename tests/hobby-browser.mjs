// One offline WebGPU visit. Use atc-heavy, CAPTURE_DIR and PLAYWRIGHT_MODULE.
// Run with unihobby for a paid kit, or baumax for relaxed free play.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';
import { decodeMap } from '../js/mapcodec.js';
import { storeChain } from '../js/stores/chains.js';
import { STRAP_ID } from '../js/stores/tie-downs.js';

const root=process.cwd(), out=process.env.CAPTURE_DIR;
if (!out || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
register(new URL('./three-alias.mjs',import.meta.url));
const { siteOf }=await import('../js/stores/site.js');
mkdirSync(out,{recursive:true});
const id=process.argv[2] || 'unihobby';
assert.ok(['unihobby','baumax'].includes(id));
const free=id==='baumax', tile=free?'0_-1':'-1_-1';
const cell=decodeMap(gunzipSync(readFileSync(root+'/public/data/regions/cz/tiles/'+tile+'.atc')));
const hall=cell.buildings.find(b=>storeChain(b)?.id===id);
const { door:{x,z}, nx,nz }=siteOf(hall,storeChain(hall),cell);
const rec={id,tile,name:hall.n,x,z,nx,nz};
const pose={x:x+nx*13,z:z+nz*13,heading:Math.atan2(nx,nz)};
const server=await createServer({configFile:false,root,logLevel:'error',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},resolve:{alias:{three:root+'/libs/three.module.js'}}});
let browser,page;
try {
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  page=await ctx.newPage();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/';
  await page.routeWebSocket('**/*',ws=>ws.url().startsWith(url.replace('http:', 'ws:')) ? ws.connectToServer() : ws.close());
  await ctx.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  page.on('pageerror',e=>console.error('pageerror',e.stack?.slice(0,600)));
  page.on('console',m=>{
    if (/WebGPU|GPUValidation|Uncaught|failed to fetch dynamically/i.test(m.text()) ||
        (m.type()==='error' && !m.text().includes('Failed to load resource'))) console.log(m.text().slice(0,450));
  });
  await page.addInitScript(({pose,free})=>{
    localStorage.setItem('atc-settings',JSON.stringify({v:2,graphicsApi:'webgpu',volume:0,preset:'medium',mouseLook:false}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,from:'cz',to:'cz',t:Date.now(),pose,carry:{devPlace:'Prodejna',live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:!free}}}}));
  },{pose,free});
  const moduleError=new Promise(resolve=>{
    page.on('pageerror',err=>resolve(err.message));
    page.on('console',m=>{ if (m.type()==='error' && /(?:Reference|Type|Syntax)Error/.test(m.text())) resolve(m.text()); });
    page.on('response',res=>{
      if (res.status()>=400 && res.url().startsWith(url+'js/')) resolve(res.url());
    });
  });
  await page.goto(url+'?devmode&people=off&loanCar=off',{waitUntil:'domcontentloaded',timeout:45000});
  const badImport=await Promise.race([moduleError,
    page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu'||window.__atc?.game?.mode==='play',null,{timeout:85000}).then(()=>null)]);
  assert.equal(badImport,null);
  const gpu=()=>page.evaluate(()=>{
    const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Need offline WebGPU');
  });
  await gpu(); console.log('API webgpu');
  await page.waitForFunction(()=>__atc.game.mode==='play'&&__atc.world?.stores?.list.length,null,{timeout:40000});
  await gpu();
  console.log(await page.evaluate(async id=>{
    (await import('/js/worldclock.js')).setSoloTime(.52);
    const {world,player,wallet}=__atc;window.S=world.stores;
    wallet.setMoney(1500);
    window.R=S.list.find(r=>r.chain.id===id);
    return {name:R?.f.n,door:[R?.doorX,R?.doorZ],position:player.pos,api:__atc.graphicsApi,mode:__atc.game.mode};
  },id));
  await page.waitForFunction(()=>window.R?.full?.shop && R.open,null,{timeout:24000});
  const settle=async(ms=550)=>{await page.waitForTimeout(ms);await gpu()};
  const shot=async label=>{await settle();await page.screenshot({path:out+'/'+id+'-'+label+'.jpg',quality:90})};
  const info=()=>page.evaluate(()=>{
    const {player:p,wallet,cam}=__atc;const {shop,layout:L}=R.full;
    return {ab:L.room.from(p.pos.x,p.pos.z).map(x=>+x.toFixed(2)),angle:cam().camYaw,y:p.y,floor:R.base+R.site.floor+.03,inside:shop.inside,door:R.doorK,hint:S.hint(),n:S.bag.items.get('tie-down-kit')??0,money:wallet.money(),order:!!shop.order,api:__atc.graphicsApi}
  });
  // Only steer using the normal game keys from here to the exit.
  // Read the actual direction again after the indoor camera takes over.
  const walk=async(a,b)=>{
    const result=await page.evaluate(([a,b])=>new Promise(resolve=>{
      const t=performance.now(),{input,player}=__atc,room=R.full.layout.room;
      const frame=()=>{
        for(const k of ['KeyW','KeyS','KeyA','KeyD'])input.keys.delete(k);
        const [u,v]=room.from(player.pos.x,player.pos.z),da=a-u,db=b-v;
        if(__atc.graphicsApi!=='webgpu'||performance.now()-t>12500||Math.hypot(da,db)<.24)return resolve(Math.hypot(da,db)<.3);
        const d=__atc.cam().camYaw-Math.atan2(R.site.nx,R.site.nz);
        const f=da*Math.cos(d)-db*Math.sin(d),right=da*Math.sin(d)+db*Math.cos(d);
        const m=Math.max(Math.abs(f),Math.abs(right));
        if(Math.abs(f)>.52*m)input.keys.add(f>0?'KeyW':'KeyS');
        if(Math.abs(right)>.52*m)input.keys.add(right>0?'KeyD':'KeyA');
        requestAnimationFrame(frame);
      };frame();
    }),[a,b]);await settle(230);console.log('walk',a,b,result,await info());if(!result)throw Error('walk failed');
  };
  await settle(1800);
  const {s,t,bd}=await page.evaluate(()=>{const L=R.full.layout;return {s:L.shelf,t:L.till,bd:L.room.bd}});
  console.log({s,t,bd,initial:await info()});
  await page.evaluate(()=>__atc.input.dragY=-80);await settle(850);
  await shot('01-vstup');
  await page.evaluate(()=>__atc.input.dragY=80);await settle(400);
  await walk(1.3,bd);await shot('02-uvnitr');
  await walk(3.35,bd);
  const across=Math.sign(t.b-s.b)*.87/.004;
  await page.evaluate(dx=>__atc.input.dragX=-dx,across);await shot('06-sortiment');
  await page.evaluate(dx=>__atc.input.dragX=dx,across);await settle(320);
  await walk(s.a-.65,s.b);await shot('03-popruhy');
  await page.keyboard.press('e');await settle();console.log('pickup',await info());assert.ok((await info()).order);
  await page.evaluate(k=>__atc.input.dragX=(Math.PI-k*.38)/.004,Math.sign(t.b-s.b));await settle(450);await shot('05-pokladna');
  await page.evaluate(k=>__atc.input.dragX=k*.38/.004,Math.sign(t.b-s.b));await settle(350);
  await walk(t.a+.2,s.b);
  await walk(t.a+.2,t.b);
  await page.keyboard.press('e');await settle(380);await page.keyboard.press('e');await settle(250);
  const sale=await info();console.log('sale',sale);assert.equal(sale.money,free?1500:1251);assert.equal(sale.n,1);
  await page.keyboard.press('i');await settle();await shot('04-taska');
  const panel=await page.locator('.atc-pn-back.atc-open').innerText({timeout:2000});
  assert.match(panel,/Výbava/);assert.doesNotMatch(panel,/Sníst|Vypít/);
  const opened=()=>page.locator('.atc-pn-back.atc-open').count();
  await page.mouse.move(719,437);await page.mouse.down();await page.mouse.move(86,62,{steps:10});await page.mouse.up();
  assert.equal(await opened(),1);
  await page.mouse.click(86,62);await settle(230);assert.equal(await opened(),0);
  await page.keyboard.press('i');await settle(230);assert.equal(await opened(),1);
  await page.keyboard.press('Escape');await settle();assert.equal(await opened(),0);
  console.log('Bag drag, outside click, Escape OK');
  await walk(t.a+.2,s.b);await walk(-4,bd);assert.equal((await info()).inside,false);
  const saved=await page.evaluate(()=>localStorage.getItem(S.bag.key));console.log('saved',saved);
  assert.equal(JSON.parse(saved)[STRAP_ID],1);
  writeFileSync(out+'/'+id+'-test.json',JSON.stringify({pose,rec,s,t,sale,panel,end:await info()},null,2));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu'&&__atc.game.mode==='play'&&__atc.world?.stores,null,{timeout:85000});
  await gpu();
  const reload=await page.evaluate(()=>({n:__atc.world.stores.bag.items.get('tie-down-kit'),key:__atc.world.stores.bag.key,api:__atc.graphicsApi}));
  console.log('reload',reload);assert.equal(reload.n,1);
} catch(e) {
  console.error(e);
  if(page && !page.isClosed()) {
    const api=await page.evaluate(()=>window.__atc?.graphicsApi).catch(()=>null);
    if(api==='webgpu') {
      console.log(await page.evaluate(()=>({mode:__atc.game.mode,txt:document.body.innerText.slice(-450),player:__atc.player?.pos,tod:__atc.tod})));
      await page.screenshot({path:out+'/'+id+'-debug.jpg',quality:86,timeout:4500}).catch(()=>{});
    } else console.log('API',api);
  }
  process.exitCode=1;
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
