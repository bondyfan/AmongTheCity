// Run from the repository with atc-heavy. Never use a player's profile.
import { play } from '../../desktop/native/play.mjs';
import { menu } from './menu.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const profile=mkdtempSync(join(tmpdir(),'atc-display-test-'));
process.env.ATC_OUTPUT=profile;
let result=1;
try {
  await play({menu,async entered({game,selected,hud,display,state,meter}){
    const {ui,a,graphics}=game;
    assert.equal(a.graphicsApi,'webgpu');
    assert.equal(graphics.backend.device,selected.device);
    console.log('Verified WebGPU',graphics.backend.label);
    const {win,sdl}=ui;
    const field=q=>document.querySelector('#atc-set '+q);
    const shadow=()=>field('[name=shadows]');
    const tap=key=>{
      for(const type of ['keyDown','keyUp'])win.emit(type,{scancode:sdl.keyboard.SCANCODE[key],key,repeat:false});
    };
    const paint=()=>{
      hud.paint(a,state,meter,false);
      ui.paint({menu:false,game:a});
      if(game.host.errors.length)throw game.host.errors[0];
    };
    const frame=async()=>{
      while(!game.frame())await wait(5);
      assert.equal(a.graphicsApi,'webgpu');
      paint();
      display.updateHud(hud.g,true);
      await display.present(true);
    };
    const click=selector=>{
      assert(ui.click(selector),selector);
      paint();
    };
    const show=q=>{
      for(let i=0;i<32;i++){
        if(ui.hits.some(h=>h.el.matches(q)&&h.y>158&&h.y+h.h<671))return;
        win.emit('mouseWheel',{x:450,y:380,dy:-1});
        paint();
      }
      throw Error('Control not visible '+q);
    };
    await frame();
    if(document.body.classList.contains('story-cinema'))tap('ESCAPE');
    for(let i=0;i<420;i++){
      a.stepGame(1/60,1/60);
      await wait(2);
      if(!document.getElementById('enter-overlay') && !document.body.classList.contains('story-cinema'))break;
    }
    await frame();
    console.log('Free game ready',a.career.welcomeReady(),a.career.kubaCampaign()?.phase);
    assert(!document.body.classList.contains('story-cinema'));
    tap('F2');
    await frame();
    assert.equal(ui.modal()?.id,'atc-set');
    const scale=field('[name=resScale]');
    scale.value='0.75';
    scale.dispatchEvent(new window.Event('change',{bubbles:true}));
    await frame();
    assert.deepEqual([display.scene.width,display.scene.height],[960,540]);
    console.log('Verified 75% resolution on the live renderer');
    const showFPS=field('[name=showFps]').checked;
    click('[name=showFps]');
    assert.equal(a.settings.showFps,!showFPS);
    show('[name=shadows]');
    assert(shadow().checked);
    click('[name=shadows]');
    assert(!a.settings.shadows);
    for(const key of ['shadowRes','globalIllumination'])assert(field('[name='+key+']').disabled);
    click('[name=shadows]');
    assert(a.settings.shadows);
    for(const key of ['shadowRes','globalIllumination'])assert(!field('[name='+key+']').disabled);
    show('[name=weather]');
    const weather=field('[name=weather]');
    const initial=weather.value;
    click('[name=weather]');
    assert.notEqual(weather.value,initial);
    assert.equal(a.settings.weather,weather.value);
    await frame();
    console.log('Verified shadows, dependent controls, weather and FPS setting');
    click('.atc-set-tab[data-tab=game]');
    const range=ui.hits.find(h=>h.el.type==='range');
    assert(range);
    const mouse=(action,x,y)=>win.emit('mouseButton'+action,{button:1,x,y});
    mouse('Down',range.x+range.w*.3,range.y+12);
    mouse('Up',6,12);
    assert(ui.modal());
    click('input[type=range]');
    assert.equal(a.settings.volume,.5);
    click('.atc-set-tab[data-tab=story]');
    const launch='.atc-set-page.on .atc-set-act';
    assert.match(field('.atc-set-page.on').textContent,/S Kubou na Dubinu/);
    click(launch);
    await frame();
    assert(document.querySelector('.atc-phone-back.atc-open'));
    assert.match(ui.modal().textContent,/Kampaně/);
    tap('ESCAPE');
    await frame();
    assert(!ui.modal());
    tap('F2');
    await frame();
    mouse('Down',6,12);
    mouse('Up',550,400);
    assert(ui.modal());
    mouse('Down',6,12);
    win.emit('fingerCancel',{fingerId:6n});
    mouse('Up',6,12);
    assert(ui.modal());
    mouse('Down',6,12);
    mouse('Up',6,12);
    assert(!ui.modal());
    await frame();
    const pairs=new Map(JSON.parse(readFileSync(join(profile,'profile.json'),'utf8')));
    const saved=JSON.parse(pairs.get('atc-settings'));
    assert.equal(saved.volume,.5);
    assert.equal(saved.showFps,!showFPS);
    console.log('Verified volume, campaign phone app, dismissal and persisted settings');
    result=0;
  }});
} catch(error){console.error(error);}
finally {rmSync(profile,{recursive:true,force:true});}
process.exit(result);
