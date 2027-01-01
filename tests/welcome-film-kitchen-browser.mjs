// One real welcome run through the menu. The observer never moves a player,
// camera or building. Use CAPTURE_DIR on the external volume with atc-heavy.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if(!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {CAPTURE_DIR:dir, RECORD, TOUCH, REDUCED, SKIP, API='webgpu',PRESET='low'}=process.env;
const viewport=TOUCH ? {width:390,height:844} : {width:1280,height:720};
const errors=[], frames=[], writes=[];
let server,browser,page,session;
try {
  if(dir) await mkdir(dir,{recursive:true});
  server=await createServer({
    server:{host:'127.0.0.1',port:5603,watch:null,hmr:false},
    logLevel:'error',plugins:[{name:'kitchen-observer',enforce:'pre',transform(code,id) {
      if(id.endsWith('/js/welcome/film/director.js'))
        return code.replace('sound.sync(t);','sound.sync(t); window.observeKitchen(t,shots[index].name,ctx);');
    }}],
  });
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport,isMobile:!!TOUCH,hasTouch:!!TOUCH,
    reducedMotion:REDUCED?'reduce':'no-preference'});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,512));});
  page.on('console',m=>{
    if(/\[welcome film\]|\[welcome\] film/.test(m.text())) {
      errors.push(m.text().slice(0,500)); console.error(errors.at(-1));
    }
  });
  await page.route('**/*',r=>{
    const req=r.request();
    if(req.url().startsWith(url+'account/')) return r.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(settings=>{
    for(const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify(settings));
    window.samples=[];
    const rooms=new Set();
    window.observeKitchen=(t,name,{scene,world,camera,player})=>{
      const sim=world.interiors;
      if(!samples.length) {
        const {update,_drop}=sim;
        window.released=()=>!scene.getObjectByName('welcome-film/kitchen') && sim.update===update &&
          sim._drop===_drop && ![...sim.models.values()].some(m=>rooms.has(m.house) && m.house.flat);
      }
      const stage=scene.getObjectByName('welcome-film/kitchen');
      const row={t,name,stamp:performance.timeOrigin+performance.now(),eye:camera.position.toArray(),
        player:[player.pos.x,player.y,player.pos.z],caption:document.querySelector('.wf-text')?.textContent};
      if(name==='kitchen') {
        const actors=[];
        stage.traverse(o=>{if(o.userData.avatar) actors.push(o.userData.avatar);});
        const m=[...sim.models.values()].find(m=>m.house?.flat && m.house.detail);
        const h=m?.house;
        if(h) rooms.add(h);
        Object.assign(row,{actors,id:m?.f._id,key:h?.key,feature:m?.f.o[0],floor:h?.fi,door:h?.flat.door.num,y:h?.floor.y,
          windows:h?.flat.windows.length,visit:!!sim.visit.house,rooms:rooms.size,
          model:m && m.group.parent===scene && sim.models.get(m.f._id)===m});
      } else if(t>13.4) {
        row.done=window.released();
      }
      samples.push(row);
    };
  },{preset:PRESET,graphicsApi:API,mouseLook:false,v:2,season:'summer',weather:'clear'});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:95000});
  await page.locator('.atc-welcome').click();
  await page.waitForFunction(()=>samples.at(-1)?.t>=5.96,null,{timeout:150000});
  if(SKIP) {
    await page.waitForFunction(()=>samples.at(-1)?.t>=7.32);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore');
  } else if(dir && RECORD) {
    session=await page.context().newCDPSession(page);
    session.on('Page.screencastFrame',({data,metadata,sessionId})=>{
      const name='frame-'+frames.length+'.jpg';
      frames.push({name,stamp:metadata.timestamp*1000});
      writes.push(writeFile(join(dir,name),Buffer.from(data,'base64')).catch(e=>errors.push(e.message)));
      session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    });
    await session.send('Page.startScreencast',{format:'jpeg',quality:94,maxWidth:viewport.width,maxHeight:viewport.height});
  } else if(dir) {
    for(const at of [6.82,7.53,8.52,9.61,10.19,11.44,12.42,13.07]) {
      await page.waitForFunction(t=>samples.at(-1).t>=t,at);
      if(await page.evaluate(()=>samples.at(-1).name!=='kitchen')) break;
      await page.screenshot({path:join(dir,'t'+at+'.jpg'),quality:95});
    }
  }
  if(!SKIP) await page.waitForFunction(()=>samples.at(-1).t>13.6,null,{timeout:60000});
  if(session) await session.send('Page.stopScreencast');
  const data=await page.evaluate(()=>({samples,api:__atc.graphicsApi,preset:__atc.settings.preset,
    released:released(),phase:__atc.career.welcome()?.phase}));
  const take=data.samples.filter(s=>s.name==='kitchen');
  const gaps=take.slice(1).map((s,i)=>s.stamp-take[i].stamp);
  console.log({api:data.api,preset:data.preset,samples:take.length,frames:frames.length,
    maxInterval:Math.max(...gaps),wall:take.at(-1)?.stamp-take[0]?.stamp,
    first:take[0],last:take.at(-1),released:data.released,phase:data.phase,errors});
  if(dir) await writeFile(join(dir,'report.json'),JSON.stringify({...data,frames,errors}));
  assert.ok(take.length>1,'Kitchen missing from real film');
  for(const s of take) {
    assert.ok(s.model && !s.visit && s.rooms===1 && s.floor===1 && s.door===1 && s.windows===2);
    assert.deepEqual(s.actors,['f02','cm01','cf01']);
    assert.deepEqual(s.feature,[343.6,-280]);
    assert.deepEqual(s.player,take[0].player);
  }
  assert.ok(data.released);
  if(SKIP) {
    assert.equal(data.samples.at(-1).name,'kitchen');
    assert.equal(data.phase,'explore');
  }
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await Promise.all(writes);
}
