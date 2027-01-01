import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {join} from 'node:path';

let step=0,last=0,body,adultWoman;
const file=name=>join(process.env.ATC_OUTPUT,name+'.png');
export async function menu({ui,display,selected,portrait}){
  assert.equal(display.device,selected.device);
  if(!last)last=performance.now();
  if(performance.now()-last>120000)throw Error('Menu stalled at '+step+' '+document.querySelector('.fp-status')?.textContent);
  const next=()=>{console.log('Native menu step',step++);last=performance.now();};
  if(step===0){
    if(!ui.images.size||performance.now()-last<350)return;
    await display.save(file('Menu'));
    assert(ui.click('#atc-gear'));next();
  }else if(step===1){
    assert(document.querySelector('#atc-set.atc-open'));
    await display.save(file('Settings'));
    ui.escape();next();
  }else if(step===2){
    assert(ui.click('.atc-welcome'));next();
  }else if(step===3){
    const c=document.querySelector('.fp-stage canvas');
    if(!c||!portrait(c))return;
    assert.equal(c.dataset.api,'webgpu');
    if(document.querySelector('.fp-go.fp-new')){
      assert(ui.click('.fp-new'));
      return;
    }
    const name=document.querySelector('.fp-name input');
    if(name){
      name.value='Roman Čáp';
      name.dispatchEvent(new window.Event('input',{bubbles:true}));
      assert(ui.click('.fp-go'));
      return;
    }
    assert.match(c.dataset.body,/^hg_/);
    if(document.querySelector('.fp-go')?.textContent.includes('Pokračovat')){
      body=c.dataset.body;
      console.log('Restoring HG checkpoint',body);
      step=6;
      assert(ui.click('.fp-go'));next();
      return;
    }
    const {creatorOptions}=await import('../../js/characters/appearance.js');
    assert.equal(creatorOptions().identities.length,120);
    const first=document.querySelector('.atc-cr-faces button:not([aria-pressed=true])');
    assert(first);
    body=first.dataset.field.slice(4);
    assert(ui.click('[data-field="'+first.dataset.field+'"]'));
    next();
  }else if(step===4){
    const c=document.querySelector('.fp-stage canvas');
    if(c.dataset.body!==body||!portrait(c)||!document.querySelector('.atc-cr-faces button[style*="data:image"]'))return;
    assert.equal(c.dataset.api,'webgpu');
    if(performance.now()-last<1300)return;
    await display.save(file('Character'));
    assert.equal(document.querySelector('.fp-go').textContent,'Další');
    assert(ui.click('.fp-go'));
    next();
  }else if(step===5||step===6){
    const c=document.querySelector('.fp-stage canvas');
    const isFace=step===5;
    if(!portrait(c)||!document.querySelector(isFace?'[data-face]':'[data-body-field]'))return;
    assert.equal(c.dataset.api,'webgpu');
    if(isFace){
      const {creatorOptions}=await import('../../js/characters/appearance.js');
      const selectedBody=creatorOptions().identities.find(person=>person.id===body);
      assert(selectedBody);
      const age=document.querySelector('.fp-fields input[data-age]');
      assert.ok(age && ui.hits.some(h=>h.el===age));
      adultWoman=selectedBody.sex==='f' && age.valueAsNumber>=18;
    }
    const fields=isFace?'input[data-face]':'input[data-body-field]';
    const sliders=document.querySelectorAll('.fp-fields '+fields);
    assert.equal(sliders.length,isFace?50:adultWoman?4:2);
    assert.ok([...sliders].every(input=>input.type==='range'));
    if(!isFace)assert.ok([...sliders].every(input=>ui.hits.some(h=>h.el===input)));
    assert.equal(document.querySelector('.fp-go').textContent,isFace?'Další':'Začít v Pardubicích');
    assert(ui.click('.fp-go'));next();
  }
}
export async function entered({game,display,hud,state,meter,selected}){
  const {a,choice,graphics,ui}=game;
  assert.equal(a.graphicsApi,'webgpu');
  assert.equal(graphics.backend.device,selected.device);
  assert.equal(step,7);
  assert(choice.freeLook.includes(body));
  console.log('Native API verified:',a.graphicsApi,graphics.backend.label,display.mode,'HG',body);
  const skip=document.querySelector('.welcome-film button');
  skip?.click();
  for(let i=0;i<80;i++){a.stepGame(1/60,1/60);await wait(1);}
  while(!game.frame())await wait(8);
  hud.paint(a,state,meter);
  ui.paint({menu:false,game:a});
  display.updateHud(hud.g,true);
  await display.present(true);
  await display.save(file('Player'));
  const {freeProfiles}=await import('../../js/free-profiles.js');
  const profile=freeProfiles().profiles.find(p=>p.code===choice.freeLook);
  assert(profile?.resume,'Persistent character checkpoint missing');
  console.log('Native character selected',body,'resume',profile.resume);
  assert(ui.click('#atc-gear'));
  assert(document.querySelector('#atc-set.atc-open'));
  ui.escape();
  console.log('Native menu check passed');
}
