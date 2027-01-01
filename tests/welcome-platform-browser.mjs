// One local WebGPU game, through Hrát zdarma. Hold only the director's
// playhead so that the compositor presents the exact requested frames.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR: dir, PORTRAIT, DIAGNOSE } = process.env;
const frames = [], errors = [];
let server, browser, page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({
    server:{host:'127.0.0.1',port:5497,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'platform-stills',enforce:'pre',transform(code,id) {
      if (!id.endsWith('/js/welcome/film/director.js')) return;
      const source=code.replace(/t \+= [^;]+;/,'$& t=Math.min(t,window.stopAt);')
        .replace('sound.sync(t);', 'sound.sync(t); window.shotTime=t; window.filmContext=ctx;');
      if (!source.includes('window.stopAt') || !source.includes('window.shotTime')) throw Error('Director hook missing');
      return source;
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:PORTRAIT ? {width:390,height:844} :
    {width:1280,height:720},isMobile:!!PORTRAIT,hasTouch:!!PORTRAIT});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
  page.on('console',m=>{
    if (/\[welcome film\]|\[welcome\] film/.test(m.text())) {
      errors.push(m.text().slice(0,240));
      console.error(errors.at(-1));
    }
  });
  await page.route('**/*',route=>{
    const r=route.request();
    if (r.url().startsWith(url+'account/')) return route.fulfill({json:{}});
    return r.url().startsWith(url) && r.method()==='GET' ? route.continue() : route.abort();
  });
  await page.addInitScript(()=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'high',graphicsApi:'webgpu',v:2,season:'summer',weather:'clear',volume:0,mouseLook:false}));
    window.stopAt=4.2;
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  await page.locator('.atc-welcome').click();
  for (const time of [4.2,5.75]) {
    await page.evaluate(t=>{window.stopAt=t;},time);
    await page.waitForFunction(t=>window.shotTime>=t,time,{timeout:120000});
    const frame=await page.evaluate(async diagnose=>{
      const {graphicsApi:api,settings}=window.__atc;
      const canvas=document.querySelector('#atc-webgpu');
      if (api!=='webgpu' || !canvas?.width || !canvas.height || !canvas.getClientRects().length)
        throw Error('Missing active WebGPU canvas');
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
      const {scene,world,camera}=window.filmContext;
      const station=world.stationPassages.nearby(0,0);
      const root=scene.getObjectByName('welcome-film/arrival');
      const train=root.getObjectByName('arrival-pendolino');
      // Resident avatars use a private detached bone palette. Check the
      // actual lowest skinned vertex as well as the walker's origin.
      function soles(mesh) {
        if (mesh.bindMode!=='detached') return null;
        const {position:p,skinWeight:w,skinIndex:j}=mesh.geometry.attributes;
        const bones=mesh.skeleton.boneMatrices;
        let min=Infinity;
        for (let i=0;i<p.count;i++) {
          let y=0;
          for (let k=0;k<4;k++) {
            const m=16*j.getComponent(i,k);
            y+=w.getComponent(i,k)*(bones[m+1]*p.getX(i)+bones[m+5]*p.getY(i)+bones[m+9]*p.getZ(i)+bones[m+13]);
          }
          min=Math.min(min,y);
        }
        return Math.round(min*1000);
      }
      const people=root.children.filter(o=>o!==train).map(o=>({
        pos:o.position.toArray(),floor:world.walkY(o.position.x,o.position.z),
        actor:o.getObjectByProperty('isSkinnedMesh',true)?.name,
        soleMm:soles(o.getObjectByProperty('isSkinnedMesh',true)),
      }));
      const result={time:window.shotTime,api,preset:settings.preset,buffer:[canvas.width,canvas.height],
        eye:camera.position.toArray(),station:station.platformsGroup.parent===scene && station.name,
        cars:train.visible && train.children.length,cab:train.children[0].position.toArray(),people};
      const {Raycaster,Vector3}=await import('/libs/three.module.js');
      const {consist}=await import('/js/railfleet/fleet.js');
      const {bogie}=consist('pendolino')[0];
      const objects=[];
      scene.traverseVisible(o=>{
        if (o.isMesh && !o.material.transparent && (o.geometry.attributes.surf || o.parent===station.platformsGroup)) objects.push(o);
      });
      const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,3);
      result.railClearanceMm=[];
      for (const front of [-bogie,bogie]) for (const axle of [-1.24,1.24]) for (const side of [-.7175,.7175]) {
        const contact=train.children[0].localToWorld(new Vector3(side,0,front+axle));
        ray.ray.origin.copy(contact).y+=1;
        const rail=ray.intersectObjects(objects,false).find(h=>h.object.geometry.attributes.surf?.getX(h.face.a)===11);
        result.railClearanceMm.push(rail ? Math.round((contact.y-rail.point.y)*1000) : null);
      }
      if (diagnose) {
        const {worldAt}=await import('/js/station-layout.js');
        result.profile=[];
        const cross=[15.82,16.54,17.24,17.8,18.3,18.95,19.45,19.81,20.3,21.5,23];
        const ties=Array.from({length:10},(_,i)=>[85+i*.1,16.54]);
        for (const [u,v] of [...cross.map(v=>[85.1,v]),...ties]) {
          const {x,z}=worldAt(station,u,v);
          const y=world.terrain.heightAt(x,z);
          ray.ray.origin.set(x,y+1.5,z);
          result.profile.push([u,v,y.toFixed(3),world.heightAt(x,z,y+1).toFixed(3),
            ...ray.intersectObjects(objects,false).map(h=>
              [h.object.name,h.object.geometry.attributes.surf?.getX(h.face.a),h.point.y.toFixed(3)].join('/'))]);
        }
      }
      return result;
    },!!DIAGNOSE && time===4.2);
    console.log(JSON.stringify(frame));
    frames.push(frame);
    if (dir) await page.screenshot({path:join(dir,time+'.jpg'),quality:95});
    assert.equal(frame.cars,7);
    assert.equal(frame.station,'Pardubice hl. n.');
    assert.equal(frame.preset,'high');
    assert.equal(frame.people.length,2);
    for (const person of frame.people) {
      assert.ok(Math.abs(person.pos[1]-person.floor)<.001);
      if (person.soleMm!==null) assert.ok(Math.abs(person.soleMm)<7);
    }
    assert.ok(frame.railClearanceMm.every(d=>d!==null && Math.abs(d)<12));
    assert.equal(frame.time,time);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__atc.career.welcome()?.phase==='explore');
  const released=await page.evaluate(()=>!window.__atc.scene.getObjectByName('welcome-film/arrival'));
  if (dir) await writeFile(join(dir,'report.json'),JSON.stringify({frames,released,errors},null,2));
  assert.ok(released);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
