// Local Chrome regression. Set PLAYWRIGHT_MODULE to the path to playwright-core/index.mjs.
import { CLUBS, MARKS } from '../js/clubs/plan.js';
import { createServer } from 'vite';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output = process.env.CLUB_OUT || mkdtempSync(join(tmpdir(),'atc-clubs-'));
const server = await createServer({server:{host:'127.0.0.1',port:5322,hmr:false,watch:null}});
const errors = [], report = [];
const phase = process.argv[2] || 'play';
let browser, p;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  p = await browser.newPage({viewport:{width:1366,height:824}});
  p.on('dialog',d=>{console.log(d.message());d.dismiss()});
  p.setDefaultTimeout(120000);
  p.on('pageerror',e=>{errors.push(e.message); console.log(e.stack?.slice(0,600));});
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,400));});
  await p.route('**/server-config.js*',r=>r.fulfill({contentType:'text/javascript',body:"export const SERVER_URL=''"}));
  await p.route(/^https:\/\//,r=>r.request().url().includes('streamtheworld.com')?r.continue():r.abort());
  await p.addInitScript(()=>localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,volume:.7,v:2})));
  await p.addInitScript(()=>setInterval(()=>{if(window.__atc?.game.mode!=='play') console.warn('status',document.body.innerText.slice(-200))},10000));
  p.on('console',m=>{if(m.text().startsWith('status'))console.log(m.text())});
  await p.goto(server.resolvedUrls.local[0]+'?devmode',{waitUntil:'domcontentloaded'});
  console.log('menu');
  await p.locator('.atc-mode.free').click();
  await p.locator('.atc-cities input').check();
  await p.getByRole('button',{name:'Pardubice',exact:true}).click();
  console.log('starting');
  await p.waitForFunction(()=>window.__atc?.game.mode==='play' && !!__atc.world,null,{timeout:900000,polling:500});
  console.log('playing',output);
  await p.evaluate(async()=>{
    window.A=__atc;
    const wc=await import('/js/worldclock.js');
    wc.overrideTod(22/24); wc.overrideSky(22/24);
  });
  for (const [i,{x,z,angle}] of CLUBS.entries()) {
    const name=i?'pes':'bar';
    await p.evaluate(({x,z,angle})=>{
      const s=Math.sin(angle),c=Math.cos(angle);
      window.local=()=>{const {x:a,z:b}=A.player.pos;return [(a-x)*c-(b-z)*s,(a-x)*s+(b-z)*c,A.player.y]};
      window.place=(u,v)=>{
        Object.assign(A.player.pos,{x:x+c*u+s*v,z:z-s*u+c*v});
        const q=A.player.pos;
        A.player.y=A.world.heightAt(q.x,q.z);
        A.player.vy=A.player.speed=0;
        A.player.heading=angle-Math.PI;
        A.input.dragX=(A.cam().camYaw-A.player.heading)/.004;
        A.input.dragY=(.17-A.cam().camPitch)/.004;
      };
      place(0,-8);
    },{x,z,angle});
    await p.waitForFunction(()=>A.world.terrain.ready(A.player.pos.x,A.player.pos.z));
    await p.waitForTimeout(5000);
    await p.evaluate(()=>place(0,-8));
    await p.waitForTimeout(2200);
    const record = await p.evaluate(async({x,z})=>{
      const f=A.world.buildingAt(x+1,z+1);
      const start=performance.now(); let frames=0;
      do {await new Promise(requestAnimationFrame);frames++} while(performance.now()-start<5000);
      return {local:local(),cam:A.cam(),fps:frames*1000/(performance.now()-start),draw:A.renderer.info.render.calls,
        building:[f?.n,f?._id,f?.o[0],A.interiors.modelAt(x+1,z+1)?.f?.n,A.world.stores?.at(x+1,z+1)?.f?.n],
        ground:[0,1,6,12,22].map(d=>A.world.heightAt(x+d,z)),preset:A.settings.preset};
    },{x,z});
    console.log(name,record);
    report.push({name,...record});
    const shot=label=>p.screenshot({path:join(output,[phase,name,label].join('-')+'.jpg'),quality:94});
    await shot('street');
    if(i===0) {
      await p.keyboard.press('m');
      await p.waitForFunction(()=>A.worldMap.open && A.worldMap.markers?.some(m=>m.kind==='club'),null,{timeout:8000});
      const names=await p.evaluate(()=>{
        const map=A.worldMap;
        map.cx=1270;map.cz=-1270;
        map.zoom=map.cv.height/(2440*map.k0);
        map._draw();
        return map.markers.filter(m=>m.kind==='club').map(m=>m.label);
      });
      console.log('club markers',names);
      assert.deepEqual(names,MARKS.map(c=>c.label));
      await shot('map');
      await p.keyboard.press('m');
      await p.waitForFunction(()=>!A.worldMap.open);
    }
    for (const [target,label] of i ? [[11,'floor'],[-5,'exit']] : [[3.5,'stairs'],[17,'floor'],[-5,'exit']]) {
      const positive=target>0;
      const key='w';
      if(!positive) {
        await p.evaluate(angle=>{A.input.dragX=(A.cam().camYaw-angle)/.004;},angle);
        await p.waitForTimeout(300);
      }
      await p.keyboard.down(key);
      await p.waitForFunction(({target,positive})=>positive?local()[1]>=target:local()[1]<=target,
        {target,positive},{timeout:18000,polling:'raf'}).catch(()=>{});
      await p.keyboard.up(key);
      await p.waitForTimeout(540);
      const check=await p.evaluate(()=>{
        const clubs=A.world.clubs;
        return {local:local(),cam:A.cam(),inside:clubs.inside(A.player.pos.x,A.player.pos.z,A.player.y),
          hint:clubs.hint(A.player),guests:clubs.near?.guests?.people.length,status:clubs.sound.rx.status,
          hz:clubs.sound.place?.hz,active:A.game.mode};
      });
      console.log(JSON.stringify({name,label,...check}));
      report.push({name,label,...check});
      await shot(label);
      if(Math.abs(check.local[1]-target)>3) break;
    }
  }
  assert.deepEqual(errors,[]);
  assert.equal(report.length,7);
  for(const s of report.filter(r=>r.label)) {
    assert.equal(s.inside,s.label!=='exit');
    if(s.inside) assert.ok(s.cam.armFoot && s.guests>20 && s.hint.includes('Evropa 2'));
  }
} catch (e) {
  console.error(await p?.evaluate(()=>[document.body.innerText.slice(-450),window.A?.player?.pos]).catch(()=>null));
  await p?.screenshot({path:join(output,phase+'-error.jpg')}).catch(()=>{});
  throw e;
} finally {
  writeFileSync(join(output,phase+'.json'),JSON.stringify(report,null,2));
  await browser?.close();
  await server.close();
}
