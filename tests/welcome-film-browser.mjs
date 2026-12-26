// Play through the real menu in one isolated profile. No remote requests,
// saved games, race writes or overrides of the player's controls.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { installRecorder } from './welcome-film-record.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR: dir, SKIP, TOUCH, PORTRAIT, REDUCED, RECORD, PRESET = 'high',
  API = 'webgpu', OMIT, HOUR, MUTE, INSPECT, SKIP_AT } = process.env;
assert.equal(API,'webgpu','Capture requires WebGPU');
assert.ok(!(INSPECT && RECORD), 'Keep the inspection lens out of the film recording');
const errors = [], frames = [], writes = new Set();
let server, browser, page, session, pcm;
const viewport = PORTRAIT ? {width:390,height:844} :
  TOUCH ? { width: 844, height: 390 } : { width: 1280, height: 720 };
const capture = async name => {
  if (dir) await page.screenshot({path:join(dir, name + '.jpg'), quality:92});
};
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({
    server: { host:'127.0.0.1', port:5494, hmr:false, watch:null },
    logLevel:'error', plugins:[{ name:'welcome-film-observer', enforce:'pre',
      transform(code, id) {
        if (RECORD && id.endsWith('/js/audio.js'))
          return code.replace('dry.connect(ctx.destination);', '$& window.captureGameMix(ctx, cabinShelf, dry);');
        if (id.endsWith('/js/welcome/film/locations.js'))
          return code.replace('const previous = scene.onBeforeRender;', 'const previous = window.beforeFilmRender = scene.onBeforeRender;');
        if (OMIT && id.endsWith('/js/welcome/film/index.js'))
          return code.replace("'./" + OMIT + "/index.js'", "'./omitted/index.js'");
        if (id.endsWith('/js/welcome/film/sound.js'))
          return code.replace('source.connect(dry);', 'source.connect(dry); window.filmBus = dry;');
        if (id.endsWith('/js/welcome/film/director.js')) {
          if (INSPECT) code = code.replace('rig.frame(view, t);',
            'rig.frame(window.inspectShot(t, shots[index].name, ctx) || view, t);');
          return code.replace('sound.sync(t);', 'sound.sync(t); window.observeFilm(t, shots[index].name, ctx);');
        }
      },
    }],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport,isMobile:!!TOUCH,hasTouch:!!TOUCH,
    reducedMotion:REDUCED ? 'reduce' : 'no-preference'});
  page.on('pageerror',err=>{errors.push(err.message); console.error(err.stack?.slice(0,440));});
  page.on('console',m=>{
    if (/\[welcome film\]|\[welcome\] film/.test(m.text())) errors.push(m.text().slice(0,360));
    if (m.type()==='error' && !m.text().startsWith('Failed to load resource')) console.log(m.text().slice(0,250));
  });
  await page.route('**/*',r=>{
    const req=r.request();
    if (req.url().startsWith(url+'account/')) return r.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' ? r.continue() : r.abort();
  });
  if (RECORD) await page.addInitScript(installRecorder);
  await page.addInitScript(settings=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify(settings));
    window.samples = [];
    window.mix = [];
    window.locationsSeen = {};
    window.rooms = new Set();
    const activeHouse = world => {
      for (const {house} of world.interiors.models.values()) if (house?.flat && house.detail) return house;
    };
    // Test only. Pull back for a few frames during the SAME running game.
    // No extra scene, new player, time change, object move or second render.
    window.inspectShot = (t,name,{scene,world}) => {
      if (name==='kitchen' && (t<7 || (t>9.52 && t<10.02) || (t>12.63 && t<13.25))) {
        const {flat,floor,p:{fr}} = activeHouse(world);
        const at = (u,y,v) => [fr.cx+(flat.door.u+u)*fr.ux+(flat.door.v+v)*fr.vx,
          floor.y+y,fr.cz+(flat.door.u+u)*fr.uz+(flat.door.v+v)*fr.vz];
        const half=flat.span/2;
        const eye=t<7 ? at(half-.5,1.8,flat.depth-.5) :
          t<10 ? at(-1.85,1.74,flat.depth-.75) : at(-1.2,1.86,.48);
        return {eye,target:at(.72,1.07,t<10 ? 1.19 : 2.06),fov:64};
      }
      if (name==='mason' && (t<16.43 || t>18.78)) {
        const {x,y,z}=scene.getObjectByName('mason-pernerka').position;
        const eye=t<16.45 ? [x-6,y+3.1,z+4.4] : [x-2.65,y+1.83,z+1.62];
        return {eye,target:[x-.4,y+1.25,z],fov:48};
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(at, offset) {
      if (Math.abs(this.buffer?.duration - 40.5) < .06) {
        const row = {at,offset,ended:false,audioTime:this.context.currentTime};
        mix.push(row);
        this.addEventListener('ended',()=>{row.ended=true;});
      }
      return start.apply(this, arguments);
    };
    window.observeFilm = (t,name,ctx) => {
      const {camera, player, loanCar, world, scene} = ctx;
      const canvas = document.getElementById('atc-webgpu');
      if (!canvas || window.__atc.graphicsApi !== 'webgpu') throw Error('WebGPU presentation unavailable');
      const room = name==='kitchen' && activeHouse(world);
      if (room) rooms.add(room);
      if (name==='arrival' && t>=3.3 && locationsSeen.arrival && !locationsSeen.arrival.blender)
        locationsSeen.arrival.blender=!!scene.getObjectByName('681-blender');
      if (!locationsSeen[name]) {
        const stage = scene.getObjectByName('welcome-film/'+name);
        const station = world.stationPassages.nearby(0,0);
        const support = name==='pernerka' ? stage : stage?.getObjectByName('mason-pernerka');
        const facts = locationsSeen[name] = {camera:camera.position.toArray(), models:0, people:[],
          buffer:[canvas.width,canvas.height], activeApi:window.__atc.graphicsApi, tod:window.__atc.tod};
        stage?.traverse(o=>{
          if (o.isSkinnedMesh) facts.models++;
          if (o.userData.avatar || o.name.startsWith('street-m')) facts.people.push(o.userData.avatar || o.name);
        });
        if (room) Object.assign(facts,{house:room.key, floor:room.fi, unit:room.flat.door.num,
          y:room.floor.y, span:room.flat.span, depth:room.flat.depth, windows:room.flat.windows.length, feature:room.m.f.o[0],
          original:world.interiors.models.get(room.m.f._id)===room.m, visiting:!!world.interiors.visit.house});
        else if (support) Object.assign(facts,{site:world.pernerka.root.name, origin:support.position.toArray(),
          live:world.pernerka.root.parent===scene && world.pernerka.root.visible,
          column:support.userData.column, slab:support.userData.slab});
        else if (name==='palac' || name==='miru') Object.assign(facts,{
          door:stage.userData.door, gate:stage.userData.gate, birds:stage.getObjectByName('ptáci')?.count,
          mall:world.interiors.palac?.k.root.parent===scene,
          gallery:world.interiors.palac?.sections.some(s=>s.level===0 && s.group.visible),
          cells:[...world._streamHold.cells.keys()]
            .filter(key=>world.built.get(key)?.visible && world._detail.get(key)==='full')});
        else Object.assign(facts,{station:station?.name, platforms:station?.platformsGroup?.parent===scene,
          berth:stage?.getObjectByName('terminal-platform')?.position.x,
          bus:!!stage?.getObjectByName('terminal-cabin')});
      }
      samples.push({t,name,stamp:performance.timeOrigin+performance.now(),audioTime:window.filmBus?.context.currentTime,
        heading:player.heading, meshHeading:player.mesh.rotation.y, calm:player._cit?.state?.calm, far:camera.far,
        bikes:ctx.bikes.shown.filter(b=>b.dist<100).map(b=>b.id),
        traffic:t>26.4 ? [...ctx.traffic.cars].filter(c=>Math.abs(c.x-player.pos.x)<15 &&
          Math.abs(c.z-player.pos.z)<8).map(c=>[c.kind,c.x,c.z,c.len]) : undefined,
        eye:camera.position.toArray(),rot:camera.quaternion.toArray(),fov:camera.fov,
        near:camera.near, car:loanCar && [loanCar.x,loanCar.z], pos:[player.pos.x,player.pos.z],
        caption:document.querySelector('.wf-text')?.textContent,
        visible:ctx.scene.children.filter(c=>c.visible && c.name.startsWith('welcome-film/')).length});
    };
  },{preset:PRESET,graphicsApi:API,mouseLook:false,v:2,
    season:'summer',weather:'clear',volume:MUTE ? 0 : .7});
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  if (HOUR) await page.evaluate(async hour=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideSky(hour/24); clock.overrideTod(hour/24);
  }, Number(HOUR));
  await page.locator('.atc-welcome').click();
  if (RECORD && dir) {
    await page.waitForFunction(()=>window.__atc?.game.mode==='play',null,{timeout:150000});
    session=await page.context().newCDPSession(page);
    session.on('Page.screencastFrame',({data,metadata,sessionId})=>{
      const name='frame-'+frames.length+'.jpg';
      frames.push({name,stamp:metadata.timestamp*1000});
      const write=writeFile(join(dir,name),Buffer.from(data,'base64'));
      writes.add(write);
      write.then(()=>writes.delete(write),e=>errors.push(e.message));
      session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    });
    await session.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:viewport.width,maxHeight:viewport.height});
  }
  await page.waitForFunction(()=>samples.length,null,{timeout:150000});
  if (SKIP) {
    await page.waitForFunction(at=>samples.at(-1).t>at,Number(SKIP_AT || 1));
    await capture('before-skip');
    if (SKIP==='tap') await page.locator('.welcome-film button').tap();
    else if (SKIP==='click') await page.locator('.welcome-film button').click();
    else await page.keyboard.press(SKIP);
  } else if (dir && !RECORD) {
    const times = INSPECT ? [6.69,7.19,8.65,9.7,10.36,11.67,12.88,13.7,15.38,16.15,17.43,19.03] :
      [.96,2.38,3.54,4.2,5.75,6.3,7.19,8.65,9.7,10.36,11.67,12.88,13.7,14.98,15.58,
       16.15,17.43,18.37,19.03,19.78,20.56,21.38,22.39,22.82,23.35,23.94,24.52,25.33,26.19,
       26.86,27.93,29.19,30.41,31.39,33.38,34.33,35.35,36.55,37.23,37.9,38.6,39.4,40.13];
    for (const at of times) {
      await page.waitForFunction(t=>samples.at(-1).t>=t || __atc.career.welcome()?.phase==='explore',at);
      await capture('t'+at);
    }
  }
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore',null,{timeout:82000});
  await page.waitForTimeout(RECORD ? 1850 : 650);
  if (RECORD && dir) pcm = await page.evaluate(()=>window.recording.stop());
  if (session) await session.send('Page.stopScreencast');
  await capture('explore');
  if (pcm) {
    await writeFile(join(dir,'mix.json'),JSON.stringify(pcm));
    for (let i=0;i<pcm.frames.length;i+=16) {
      const data = await page.evaluate(first=>window.recording.bytes(first),i);
      await writeFile(join(dir,'mix.f32'),Buffer.from(data,'base64'),{flag:i ? 'a' : 'w'});
    }
  }
  const report = await page.evaluate(()=>{
    const {camera,scene,graphicsApi,career,game,player,settings}=__atc;
    return {samples,mix,locationsSeen,modelsOfFlat:rooms.size,renderRestored:scene.onBeforeRender===beforeFilmRender,
      holdReleased:!__atc.world._streamHold,
      volume:window.filmBus?.gain.value,graphicsApi,preset:settings.preset,phase:career.welcome().phase,mode:game.mode,
      quality:Object.fromEntries(['graphicsApi','preset','resScale','season','weather','globalIllumination',
        'shadows','shadowRes','groundDetail','facades','ao','bloom','rays','viewChunks','interiors']
        .map(k=>[k,settings[k]])),
      near:camera.near,fov:camera.fov,eye:camera.position.toArray(),position:[player.pos.x,player.pos.z],
      heading:player.heading,meshHeading:player.mesh.rotation.y,
      nearBikes:__atc.bikes.shown.filter(b=>b.dist<100).map(b=>b.id),
      hud:getComputedStyle(document.getElementById('hud')).visibility,
      leftovers:scene.children.filter(c=>c.name.startsWith('welcome-film/')).length,
      titles:!!document.querySelector('.welcome-film'),cinema:document.body.classList.contains('story-cinema')};
  });
  const {samples,...rest}=report;
  const names=[...new Set(samples.map(s=>s.name))];
  const fps=Object.fromEntries(names.map(name=>{
    const a=samples.filter(s=>s.name===name);
    return [name,Math.round((a.length-1)*1000/(a.at(-1).stamp-a[0].stamp))];
  }));
  const end=samples.at(-1);
  const toWalk=Math.hypot(...end.eye.map((x,i)=>x-rest.eye[i]));
  const orbitAt=31.05+(rest.locationsSeen.terminal?.berth ? 5.72 : 5.28);
  const azimuth=samples.filter(s=>s.t>=orbitAt).map(s=>Math.atan2(s.pos[0]-s.eye[0],s.pos[1]-s.eye[2]));
  let turn=0;
  for (let i=1;i<azimuth.length;i++) {
    const d=azimuth[i]-azimuth[i-1];
    turn+=Math.atan2(Math.sin(d),Math.cos(d));
  }
  const orbitDegrees=Math.round(Math.abs(turn)*180/Math.PI);
  const summary={...rest,viewport,seconds:(end.stamp-samples[0].stamp)/1000,
    fps,toWalk,orbitDegrees,car:end.car,frames:frames.length,errors,captions:[...new Set(samples.map(s=>s.caption).filter(Boolean))]};
  console.log(JSON.stringify(summary,null,2));
  if (dir) await writeFile(join(dir,'report.json'),JSON.stringify({summary,samples,frames}));
  if (pcm) {
    const start = rest.mix[0].audioTime - rest.mix[0].offset;
    assert.ok(pcm.frames.length && pcm.frames.every((f,i)=>f===pcm.frames[0]+i*8192));
    assert.ok(pcm.frames[0] / pcm.sampleRate < start);
    assert.ok((pcm.frames.at(-1)+8192) / pcm.sampleRate > start + end.t + 1);
  }
  assert.deepEqual(errors,[]);
  assert.equal(rest.graphicsApi,API);
  assert.equal(rest.preset,PRESET);
  assert.equal(rest.phase,'explore');
  assert.ok(rest.renderRestored);
  assert.ok(rest.holdReleased);
  assert.ok(samples.every(s=>Math.hypot(s.pos[0]-end.pos[0],s.pos[1]-end.pos[1])<.1));
  assert.ok(!rest.cinema && !rest.titles && !rest.leftovers && rest.hud==='visible');
  assert.ok(end.car && samples.every(s=>s.visible<=1 && s.eye.every(Number.isFinite)));
  assert.ok([...samples,rest].every(s=>Math.abs(s.heading)<.001 && Math.abs(s.meshHeading)<.001));
  assert.ok(rest.eye[2]>rest.position[1] && Math.abs(rest.eye[0]-rest.position[0])<.2);
  assert.deepEqual(rest.nearBikes,[]);
  assert.ok(samples.every(s=>!s.bikes.length));
  assert.ok(samples.every(s=>s.name!=='terminal' || s.calm!==false));
  assert.ok(samples.every(s=>s.name!=='palac' || s.far<=185));
  if (rest.locationsSeen.kitchen) assert.equal(rest.modelsOfFlat,1);
  if (!MUTE) assert.ok(rest.mix.length && rest.mix.every(s=>s.ended));
  else assert.ok(!rest.mix.length || rest.volume < .001);
  if (!SKIP) {
    assert.deepEqual(names,['arrival','kitchen','pernerka','mason','palac','miru','street','terminal'].filter(s=>s!==OMIT));
    assert.ok(toWalk<.2);
    if (!OMIT) {
      const sites=rest.locationsSeen;
      assert.ok(sites.arrival.platforms && sites.arrival.blender && sites.street.platforms && sites.terminal.bus);
      assert.ok(sites.palac.mall && sites.palac.gallery && sites.palac.door && sites.palac.models>=4);
      const lastMall=samples.filter(s=>s.name==='palac').at(-1).eye;
      if (!REDUCED) assert.ok(Math.hypot(lastMall[0]-994.5,lastMall[2]+495.7)<7);
      assert.ok(sites.miru.birds>=10 && sites.miru.models>=5 && sites.miru.cells.includes('13,-6'));
      assert.ok(sites.kitchen.original && !sites.kitchen.visiting && sites.kitchen.models>=3);
      assert.ok(Number.isInteger(sites.mason.column) && Number.isInteger(sites.mason.slab));
      assert.ok(sites.pernerka.live && sites.mason.live);
      for (const key of ['origin','site','column','slab']) assert.deepEqual(sites.pernerka[key],sites.mason[key]);
      if (!REDUCED) assert.ok(orbitDegrees>155 && orbitDegrees<212);
      assert.ok(sites.street.models>=2);
      assert.equal(summary.captions.length,6);
      assert.ok(end.t>=40.32 && end.t<40.5 && Math.abs(summary.seconds-end.t)<.4);
      assert.ok(rest.mix.length <= 2, 'unexpected audio restarts');
    }
  } else assert.ok(end.t<Number(SKIP_AT || 1)+3);
} catch (error) {
  console.error(errors,await page?.evaluate(()=>document.body.innerText.slice(0,240)).catch(()=>null));
  await capture('failure').catch(()=>{});
  throw error;
} finally {
  await session?.detach().catch(()=>{});
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await Promise.allSettled([...writes]);
  await server?.close();
}
