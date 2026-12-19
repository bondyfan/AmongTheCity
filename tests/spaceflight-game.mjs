// Browser exercise for a running free game opened with ?devmode. Pass a
// Playwright Page. Only the time between flight events is shortened.
import assert from 'node:assert/strict';
import { MISSIONS } from '../js/spaceflight/profile.js';

export async function flyCape(page, capture=async()=>{}) {
  const waitForPlay=()=>page.waitForFunction(()=>window.__atc?.game.mode==='play',null,{timeout:90000});
  const key=k=>page.keyboard.press(k);
  const state=()=>page.evaluate(()=>__atc.spaceflight.state);
  async function advance(t) {
    await page.evaluate(t=>{
      const f=__atc.spaceflight;
      f.frame(Math.max(0,t-f.state.t));
    },t);
    await page.evaluate(()=>new Promise(requestAnimationFrame));
    return state();
  }
  for(const [id,m] of Object.entries(MISSIONS)) {
    await waitForPlay();
    const local=await page.evaluate(()=>!!__atc.spaceflight);
    await page.locator('#atc-gear').click();
    await page.locator('button[data-tab=dev]').click();
    await page.locator('#atc-dev-grid button').filter({hasText:m.name}).click();
    if(local) await key('Escape');
    else {
      await page.waitForURL(/region=us-cape/);
      await waitForPlay();
    }
    await page.waitForFunction(()=>__atc.spaceflight && !document.body.dataset.panelOpen && !document.querySelector('#enter-overlay'));
    await capture(id,'pad');
    await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(()=>__atc.spaceflight.hint(),null,{timeout:45000});
    } finally {
      await page.keyboard.up('w');
      await page.keyboard.up('Shift');
    }
    await page.waitForFunction(()=>document.querySelector('#action-hint').textContent.includes('Výtahem'));
    await capture(id,'entry');
    const before=await page.evaluate(()=>[__atc.player.pos.x,__atc.player.pos.z]);
    for(let i=0;i<2;i++) {
      await key('e');
      await page.waitForFunction(()=>__atc.spaceflight.state?.phase==='lift');
      await page.evaluate(()=>__atc.spaceflight.frame(11));
      assert.equal((await state()).phase,'seat');
      if(!i) await capture(id,'seat');
      await key('Space');
      assert.equal((await advance(-5)).phase,'countdown');
      if(i) {
        await key('Escape');
      } else {
        for(const [stage,t] of [['start',3],['clouds',23],['side',m.side+2],['core',m.core+3],['orbit',m.orbit+2]]) {
          if(!Number.isFinite(t)) continue;
          const f=await advance(t);
          assert.equal(f.mission.pad,m.pad);
          if(stage==='orbit') assert.equal(f.h,m.altitude);
          if(stage==='side') assert.match(f.event,/bočních/);
          if(stage==='core') assert.match(f.event,/1\. stupně/);
          await capture(id,stage);
        }
        assert.equal((await advance(m.orbit+7)).view,'disk');
        await capture(id,'globe');
        await key('c');
        await page.waitForFunction(()=>__atc.spaceflight.state?.view==='cabin');
        await capture(id,'window');
        await key('g');
        await page.waitForFunction(()=>__atc.spaceflight.state?.view==='disk');
        await key('h');
        assert.ok(await page.locator('#atc-launch header').isHidden());
        await page.keyboard.down('ArrowRight');
        try {
          await page.waitForFunction(()=>Math.abs(__atc.spaceflight.state.yaw)>.08);
        } finally {
          await page.keyboard.up('ArrowRight');
        }
        await key('h');
        await page.locator('#atc-launch [data-key=Escape]').click();
      }
      const result=await page.evaluate(()=>{
        const {player,spaceflight,game}=__atc;
        return {pos:[player.pos.x,player.pos.z],active:spaceflight.active,
          hud:!!document.querySelector('#atc-launch') || document.body.classList.contains('atc-in-flight'),
          mode:game.mode,visible:player.mesh.visible};
      });
      assert.equal(result.mode,'play');
      assert.equal(result.active || result.hud,false);
      assert.equal(result.visible,true);
      assert.ok(Math.hypot(result.pos[0]-before[0],result.pos[1]-before[1])<1);
    }
  }
}
