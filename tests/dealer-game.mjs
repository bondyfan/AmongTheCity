// Optional local browser regression. PLAYWRIGHT_MODULE points at playwright-core.
// A fresh browser and loopback-only server leave the player's accounts alone.
import { createServer } from 'vite';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output = process.env.DEALER_OUT || mkdtempSync(join(tmpdir(),'atc-dealer-'));
const server = await createServer({server:{host:'127.0.0.1',port:5267,hmr:false,watch:null}});
const errors = [];
let browser, p;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  p = await browser.newPage({viewport:{width:1366,height:824}});
  p.on('pageerror',e=>{errors.push(e.message); console.log(e.stack?.slice(0,600));});
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160));});
  await p.route('**/server-config.js*',r=>r.fulfill({contentType:'text/javascript',body:"export const SERVER_URL=''"}));
  await p.route(/^https:\/\//,r=>r.abort());
  await p.addInitScript(()=>localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,volume:0,v:2})));
  if (process.env.DEALER_MODES) await otherModes();
  else await purchase();
} catch (e) {
  console.error(await p?.evaluate(()=>[document.body.innerText.slice(-750),window.A?.player?.pos,window.A?.dealer?.place,window.A?.dealer?.open]).catch(()=>null));
  await p?.screenshot({path:join(output,'chyba.jpg')}).catch(()=>{});
  throw e;
} finally {
  await browser?.close();
  await server.close();
}

// DEALER_MODES=1 runs the story and relaxed-world controls in isolation.
async function otherModes() {
  await p.addInitScript(()=>localStorage.setItem('atc-look','1-m06-m06'));
  await p.goto(server.resolvedUrls.local[0] + 'hra',{waitUntil:'domcontentloaded'});
  await p.locator('.atc-mode.primary').click();
  await p.waitForFunction(()=>window.__atc?.game?.mode==='play' && !!__atc.journey,null,{timeout:150000});
  await p.keyboard.press('p');
  await p.keyboard.press('l');
  assert.equal(await p.locator('.journey-phone').count(),1);
  assert.ok(await p.evaluate(()=>__atc.journey && !__atc.phone.isOpen && !__atc.dealer.place));
  console.log('Story phone retained. P and L did not interrupt prologue.');

  await p.goto(server.resolvedUrls.local[0] + 'hra',{waitUntil:'domcontentloaded'});
  await p.locator('.atc-mode.free').click();
  await p.getByRole('button',{name:'Praha',exact:true}).click();
  await p.waitForFunction(()=>window.__atc?.game?.mode==='play' && !!__atc.dealer,null,{timeout:150000});
  const inventory=await p.evaluate(()=>[1,2].map(n=>__atc.footCombat.arms.owns(n)));
  assert.deepEqual(inventory,[true,true]);
  await p.keyboard.press('p');
  await p.locator('.dc-dial').click();
  await p.waitForFunction(()=>!!__atc.dealer.place||document.querySelector('.dc-note'));
  console.log('Relaxed inventory',inventory,await p.evaluate(()=>__atc.phone.panel.body.innerText));
  assert.ok(await p.evaluate(()=>!!__atc.dealer.place));
  await p.keyboard.press('l');
  assert.match(await p.locator('.atc-phone-status').innerText(),/Jezdíš zdarma/);
  console.log('Relaxed mode inventory / P / L OK');
  await p.keyboard.press('p');
  await p.getByRole('button',{name:'Zrušit schůzku'}).click();
  await p.keyboard.press('Escape');
  await p.keyboard.press('e');
  await p.waitForFunction(()=>!!__atc.game.car && !__atc.player.boarding);
  await p.keyboard.press('p');
  await p.locator('.dc-dial').click();
  await p.waitForFunction(()=>!!__atc.dealer.place||document.querySelector('.dc-note'));
  console.log('In car',await p.evaluate(()=>__atc.phone.panel.body.innerText));
  assert.ok(await p.evaluate(()=>__atc.dealer.place?.d<=5000 && !__atc.dealer.valid()));
  assert.deepEqual(errors,[]);
}

async function purchase() {
  await p.goto(server.resolvedUrls.local[0]+'?devmode',{waitUntil:'domcontentloaded'});
  await p.locator('.atc-mode.free').click();
  await p.locator('.atc-cities input').check();
  await p.getByRole('button',{name:'Pardubice',exact:true}).click();
  await p.waitForFunction(()=>window.__atc?.game.mode==='play' && __atc.dealer,null,{timeout:150000});
  console.log('playing',output);
  await p.evaluate(async()=>{
    window.A=__atc;
    const wc=await import('/js/worldclock.js');
    wc.overrideTod(13/24); wc.overrideSky(13/24);
  });
  const press=k=>p.keyboard.press(k);
  const shot=async n=>p.screenshot({path:join(output,n+'.jpg'),quality:91});
  const wait=fn=>p.waitForFunction(fn,null,{timeout:18000});
  const click=t=>p.getByRole('button',{name:t}).click();
  await p.waitForTimeout(1250);
  await press('g');
  assert.match(await p.locator('.atc-pn-back.atc-open h2').innerText(),/PŘEHLED/);
  await press('Escape');
  for (let i=0;i<2;i++) {
    await press('l');
    assert.equal(await p.locator('.atc-phone .atc-pn-row').count(),2);
    await press('p');
    await p.locator('.dc-dial').waitFor();
  }
  await click(/Zavolat/);
  await press('Escape');
  await p.waitForTimeout(1100);
  assert.ok(await p.evaluate(()=>!A.dealer.place && !A.phone.isOpen));
  console.log('G / L / P and call cancellation OK');
  await press('2');
  assert.equal(await p.evaluate(()=>A.footCombat.arms.slot),0);
  await press('p');
  await p.waitForTimeout(350);
  await shot('01-mobil');
  const dragOutside=async selector=>{
    const rect=await p.locator(selector).boundingBox();
    await p.mouse.move(rect.x+25,rect.y+18);
    await p.mouse.down();
    await p.mouse.move(22,25,{steps:4});
    await p.mouse.up();
    assert.ok(await p.locator(selector).isVisible());
  };
  await dragOutside('.atc-phone');
  await click(/Zavolat/);
  await wait(()=>A.dealer.place || document.querySelector('.dc-note'));
  console.log(await p.evaluate(()=>[A.player.pos,A.dealer.place,A.worldMap.waypoint,A.wallet.money(),A.phone.panel.body.innerText]));
  await shot('02-hovor');
  assert.ok(await p.evaluate(()=>A.dealer.place?.d<=5000));
  await click('Zavěsit');

  await p.evaluate(()=>{
    const {x,z}=A.dealer.place.door;
    window.distance=()=>Math.hypot(x-A.player.pos.x,z-A.player.pos.z);
    const yaw=Math.atan2(A.player.pos.x-x,A.player.pos.z-z);
    A.input.dragX=(A.cam().camYaw-yaw)/.004;
    A.input.dragY=(.09-A.cam().camPitch)/.004;
  });
  await p.waitForTimeout(850);
  await shot('03-cil');
  await p.keyboard.down('Shift');
  await p.keyboard.down('w');
  await p.waitForFunction(()=>distance()<5,null,{timeout:65000});
  await p.keyboard.up('Shift');
  await p.waitForFunction(()=>distance()<1.25,null,{timeout:16000});
  await p.keyboard.up('w');
  await p.waitForTimeout(650);
  await shot('04-schuzka');
  console.log('walked',await p.evaluate(()=>[A.player.pos,distance(),A.dealer.near,A.dealer.valid()]));
  await press('e');
  await wait(()=>A.dealer.lift>.50);
  await shot('05-otevirani');
  await wait(()=>A.dealer.ready);
  await shot('06-kufr');
  await click('Vybrat S30');
  assert.ok(await p.locator('.dv-controls button').isDisabled());
  assert.match(await p.locator('.dv-controls').innerText(),/Chybí/);
  await shot('07-chybi');
  await dragOutside('.atc-trunk .atc-pn');
  await p.mouse.click(22,25);
  assert.ok(await p.evaluate(()=>!A.dealer.open && !A.footCombat.arms.owns(2) && A.wallet.money()===2500));
  await wait(()=>!A.dealer.lift);
  await press('e');
  await wait(()=>A.dealer.ready);
  await press('Escape');
  assert.ok(await p.evaluate(()=>!A.dealer.open && A.wallet.money()===2500));
  await wait(()=>!A.dealer.lift);
  await press('e');
  await wait(()=>A.dealer.ready);
  await click('Vybrat P12');
  await p.evaluate(()=>{
    window.charges=[];
    A.wallet.onChange((_,d)=>{if (d<0) charges.push(d);});
    const confirm=document.querySelector('.dv-controls button');
    confirm.click(); confirm.click();
  });
  await wait(()=>A.footCombat.arms.slot===1);
  await p.waitForTimeout(1300);
  await shot('08-nakup');
  await p.mouse.click(687,418);
  await wait(()=>A.footCombat.stats.shots===1);
  await shot('09-vystrel');
  const receipt = await p.evaluate(()=>[A.footCombat.arms.snapshot(),A.wallet.money(),A.footCombat.stats.shots,charges]);
  console.log('P12',JSON.stringify(receipt));
  assert.deepEqual(receipt,[[{slot:1,rounds:11,reserve:72}],1100,1,[-1400]]);
  await press('1');
  await press('e');
  await wait(()=>A.dealer.ready);
  await click(/Pistole P12/);
  await shot('11-vlastnictvi');
  await click('Vzít do ruky');
  await wait(()=>A.footCombat.arms.slot===1);
  assert.deepEqual(await p.evaluate(()=>[A.footCombat.arms.ammo.rounds,A.wallet.money(),charges]),[11,1100,[-1400]]);
  await press('p');
  await click('Zrušit schůzku');
  assert.ok(await p.evaluate(()=>!A.dealer.place && !A.scene.getObjectByName('dealer-van') && !A.worldMap.waypoint));
  await p.mouse.click(20,25);
  assert.ok(await p.evaluate(()=>!A.phone.isOpen && A.career.autosave('mission')));
  await p.locator('#atc-gear').click();
  await p.locator('.atc-set-tab[data-tab=dev]').click();
  await p.getByLabel('Zbraň',{exact:true}).selectOption('2');
  await click('Dát zbraň');
  await press('Escape');
  await wait(()=>A.footCombat.arms.slot===2);
  assert.deepEqual(await p.evaluate(()=>A.footCombat.arms.snapshot()),receipt[0]);
  assert.ok(await p.evaluate(()=>{
    A.wallet.setMoney(0);
    return !!A.career.reloadLast();
  }));
  assert.deepEqual(await p.evaluate(()=>[A.footCombat.arms.snapshot(),A.wallet.money(),A.footCombat.arms.owns(2)]),[receipt[0],1100,false]);
  console.log('Storno, opakovaný vstup, Dev Mode a načtení autosavu OK');
  assert.ok(!await p.evaluate(()=>document.body.innerText.includes('⚠ TypeError')));
  assert.deepEqual(errors,[]);
}
