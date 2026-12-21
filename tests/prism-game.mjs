// For an isolated, realistic Pardubice Chrome test page. Only the player is
// placed next to a route. The game positions the NPC from the shared clock.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';

export async function playPrism(p,output,small=false) {
  const town=small?'Ostřešany':'Pardubice', id=small?'575437-0':'555134-0';
  const shot=async label=>p.screenshot({path:join(output,town+'-'+label+'.jpg'),quality:92,timeout:180000});
  await reachTrader(p,id);
  const proof=await p.evaluate(id=>{
    const A=__atc,S=A.traders,a=S.actors.get(id);
    return {name:a.route.name,id,pos:[a.x,a.z],body:[a.body.group.position.x,a.body.group.position.z],
      marks:S.marks.filter(m=>m.x===a.x && m.z===a.z).length,activeBodies:S.actors.size,
      wallet:A.wallet.money(),items:S.pocket.count};
  },id);
  console.log('street',proof);
  assert.equal(proof.name,town);
  assert.equal(proof.marks,1);
  assert.deepEqual(proof.pos,proof.body);
  if(!small){
    await p.keyboard.press('m');
    await p.waitForFunction(()=>__atc.worldMap.open);
    await p.evaluate(()=>{const m=__atc.worldMap;m.zoom=Math.min(m._zoomMax(),.72/m.k0);m.cx=1690;m.cz=-740;m._draw();});
    await p.waitForTimeout(1200);
    await shot('mapa');
    await p.keyboard.press('Escape');
  }
  await p.waitForFunction(()=>!__atc.worldMap.open);
  await p.evaluate(()=>{goToTrader();__atc.traders.step(.01);tap('KeyE');});
  await p.waitForFunction(()=>__atc.traders.panel.isOpen);
  await shot('nabidka');
  await p.keyboard.press('Escape');
  const sale=await p.evaluate(()=>{
    const A=__atc,S=A.traders;
    // Run each input edge against this exact frame, also on a throttled tab.
    function open(){
      S.step(.01);
      goToTrader();
      S.step(.01);
      if(!S.near) {goToTrader();S.step(.01);}
      tap('KeyE');
      if(!S.panel.isOpen) throw Error('interaction not available');
    }
    const balance=A.wallet.money();
    A.wallet.setMoney(1);
    open();
    const refused=S.panel.body.querySelector('button').disabled;
    tap('Escape');
    if(S.panel.isOpen) throw Error('Escape did not close the panel');
    A.wallet.setMoney(balance);
    open();
    const button=S.panel.body.querySelector('button');
    button.click(); button.click();
    tap('KeyI');
    const saved=A.career.autosave('mission');
    const state=A.career.debug.store.load().state;
    return {refused,balance:A.wallet.money(),count:S.pocket.count,active:S.pocket.active,
      saved,stored:[state.money,state.lsd],carry:A.career.live().lsd};
  });
  console.log('sale',sale);
  assert.deepEqual(sale,{refused:true,balance:proof.wallet-420,count:1,active:false,saved:true,stored:[proof.wallet-420,1],carry:1});
  await shot('taska');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(2600);
  await shot('pred');
  const idle=await p.evaluate(()=>new Promise(resolve=>{
    const start=performance.now();
    let frames=0;
    function frame(t) {
      frames++;
      if(t-start<5000) return requestAnimationFrame(frame);
      resolve({fps:1000*frames/(t-start),active:__atc.traders.pocket.active});
    }
    requestAnimationFrame(frame);
  }));
  assert.equal(idle.active,false);
  const use=await p.evaluate(()=>{
    const A=__atc,S=A.traders;
    tap('KeyI');
    const button=[...document.querySelectorAll('.atc-pn-back.atc-open button')].find(e=>e.textContent==='Použít');
    if(!button) throw Error('missing item');
    button.click();button.click();
    const active=S.pocket.active;
    return {active,count:S.pocket.count,spent:A.career.live().lsd};
  });
  assert.deepEqual(use,{active:true,count:0,spent:0});
  const onset=await p.evaluate(()=>new Promise(resolve=>{
    const S=__atc.traders;
    let last=S.pocket.started*1000,maxGap=0,frames=0;
    function frame(){
      const t=performance.now();
      frames++;
      maxGap=Math.max(maxGap,t-last);
      last=t;
      if(S.pocket.active && S.vision.uniforms?.power.value!==1) return requestAnimationFrame(frame);
      resolve({frames,maxGap,elapsed:t-S.pocket.started*1000});
    }
    requestAnimationFrame(frame);
  }));
  console.log('onset',onset);
  await p.waitForTimeout(2200);
  await shot('vrchol');
  const effect=await p.evaluate(()=>new Promise(resolve=>{
    const A=__atc,S=A.traders;
    const start=performance.now();
    let frames=0;
    function frame(t) {
      frames++;
      if(t-start<5000) return requestAnimationFrame(frame);
      const measured={fps:1000*frames/(t-start),power:S.vision.uniforms?.power.value,gl:A.renderer.getContext().getError()};
      measured.roles={};
      for (const {role} of S.vision.materials.variants.values()) {
        measured.roles[role]=(measured.roles[role]??0)+1;
      }
      tap('Digit9');
      measured.soft=S.vision.soft;
      tap('Digit9');
      if(S.pocket.active) S.pocket.started=performance.now()/1000-91;
      resolve(measured);
    }
    requestAnimationFrame(frame);
  }));
  console.log('effect',effect);
  await p.waitForFunction(()=>!__atc.traders.pocket.active && !__atc.traders.vision.materials);
  await shot('po');
  const result={proof,sale,idle,use,onset,effect};
  writeFileSync(join(output,town+'.json'),JSON.stringify(result,null,2));
  assert.equal(effect.gl,0);
  assert.equal(effect.power,1);
  assert.equal(effect.soft,true);
  for (const role of ['road','sky','stone','mobile']) assert.ok(effect.roles[role],role);
  return result;
}

export async function reachTrader(p,id) {
  await p.evaluate(async id=>{
    const A=window.__atc, S=A.traders;
    S.vision.soft=false;
    const r=[...S.index.cells.values()].flat().find(r=>r.id===id);
    const {x,z}=r;
    await A.world.city.ensureTiles(x,z);
    Object.assign(A.player.pos,{x,z});
    A.player.y=A.world.surfaceY(x,z).y;
    A.player.vy=0;
    window.goToTrader=()=>{
      const a=S.actors.get(id);
      if(!a) return false;
      const p=A.player;
      for(const angle of [0,Math.PI,1.57,-1.57]){
        const yaw=a.heading+angle;
        p.pos.x=a.x+Math.sin(yaw)*2.2;
        p.pos.z=a.z+Math.cos(yaw)*2.2;
        p.y=A.world.surfaceY(p.pos.x,p.pos.z).y;
        p.heading=yaw;
        A.input.dragX=(A.cam().camYaw-yaw)/.004;
        A.input.dragY=(.11-A.cam().camPitch)/.004;
        if(S.canReach(a,3.3)) return true;
      }
    };
    window.tap=code=>{
      for(const type of ['keydown','keyup']) document.body.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code,key:code==='Escape'?code:code.slice(-1)}));
    };
  },id);
  await p.waitForFunction(()=>goToTrader(),null,{timeout:240000});
  await p.waitForTimeout(3000);
}
