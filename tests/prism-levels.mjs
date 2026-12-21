import { join } from 'node:path';
import assert from 'node:assert/strict';
import { reachTrader } from './prism-game.mjs';

export async function checkLevels(p,output) {
  const shot=async label=>{
    await p.screenshot({path:join(output,label+'.jpg'),quality:94});
    console.log('captured',label);
  };
  p.setDefaultTimeout(150000);
  await reachTrader(p,'555134-0');
  await p.evaluate(()=>{
    window.A=__atc;window.S=A.traders;
    goToTrader();S.step(.01);tap('KeyE');
  });
  const panel=p.locator('.atc-pn-back.atc-open');
  const select=n=>panel.locator('.prism-quantity select').evaluate((s,n)=>{
    s.value=String(n);
    s.dispatchEvent(new Event('change',{bubbles:true}));
  },n);
  await select(9);
  assert.ok(await panel.getByText('Koupit 9 ks').isDisabled());
  await select(3);
  await shot('nabidka');
  const [balance,fp]=await p.evaluate(()=>[A.wallet.money(),A.cam().fpView]);
  // The host may take longer to read a screenshot than the entire gesture.
  // Hold just its local animation clock, leaving the world clock untouched.
  await panel.getByText('Koupit 3 ks').evaluate(b=>{
    b.click();
    const e=S.exchange;
    window.gestureAge=.35;
    Object.defineProperty(e,'started',{get:()=>performance.now()-gestureAge*1000});
  });
  assert.deepEqual(await p.evaluate(()=>[S.pocket.count,A.wallet.money()]),[3,balance-1260]);
  console.log('paid',await p.evaluate(()=>[!!S.exchange.stopSound,S.exchange.actor.route.id]));
  for(const k of [.35,.96,1.39]){
    await p.evaluate(k=>{window.gestureAge=k;},k);
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await shot('predani-'+k);
  }
  await p.evaluate(()=>{window.gestureAge=2.2;});
  await p.waitForFunction(()=>!S.exchange);
  assert.equal(await p.evaluate(()=>A.cam().fpView),fp);
  await p.evaluate(()=>{
    window.look=(yaw,pitch)=>{
      A.input.dragX=(A.cam().camYaw-yaw)/.004;
      A.input.dragY=(pitch-A.cam().camPitch)/.004;
    };
    look(.55,-.16);
  });
  for(const level of [3,2,1]){
    await p.evaluate(()=>{ S.vision.soft=false; });
    await p.evaluate(()=>tap('KeyI'));
    await panel.locator('label').filter({hasText:new RegExp('^'+level+' ·')}).evaluate(label=>label.click());
    if(level===3) await shot('urovne');
    const used=await panel.getByText('Použít',{exact:true}).evaluate(button=>{
      button.click();
      if(!S.pocket.active) return false;
      window.age=2.1;
      Object.defineProperty(S.pocket,'started',{configurable:true,get:()=>performance.now()/1000-window.age});
      return [S.pocket.level,S.pocket.count];
    });
    assert.deepEqual(used,[level,level-1]);
    console.log('used',level);
    await p.waitForFunction(()=>S.vision.uniforms);
    await p.waitForTimeout(1200);
    await p.evaluate(()=>{window.age=13;});
    await p.waitForFunction(()=>S.vision.uniforms.power.value===1);
    await p.waitForTimeout(900);
    await shot('uroven-'+level);
    const q=await p.evaluate(()=>({
      error:A.renderer.getContext().getError(),power:S.vision.uniforms.power.value,
      giant:S.vision.giant?.hands.map(a=>[a.palm.name,...a.palm.position.toArray()]),
      shards:S.vision.shards!=null,meshes:S.vision.materials.variants.size,
      orient:A.cam().camPitch,pos:A.player.pos,
    }));
    console.log('level',level,JSON.stringify(q));
    assert.equal(q.error,0);
    assert.equal(q.power,1);
    assert.equal(!!q.giant,level===3);
    assert.equal(q.shards,level!==1);
    if(level===3) {
      await p.evaluate(()=>{look(.55,-.37);window.age=20;});
      await p.waitForFunction(()=>S.vision.uniforms.t.value>=19);
      await shot('Kolos');
      await p.evaluate(()=>{look(.55,-.49);window.age=42;});
      await p.waitForFunction(()=>S.vision.giant?.act===1);
      await shot('dalsi');
      await p.evaluate(()=>{look(.55,-.58);window.age=60.5;});
      await p.waitForFunction(()=>!S.vision.giant);
      await p.evaluate(()=>{window.age=72;});
      await p.waitForFunction(()=>S.vision.giant?.act===2);
      await shot('treti');
      await p.evaluate(()=>{look(.55,-.16);window.age=45;});
    }
    await p.evaluate(()=>tap('Digit9'));
    await p.waitForFunction(()=>S.vision.uniforms.power.value===.28);
    await p.evaluate(()=>{
      delete S.pocket.started;
      S.pocket.started=performance.now()/1000-13;
      tap('Digit0');
    });
    await p.waitForFunction(()=>!S.pocket.active&&!S.vision.materials&&!S.vision.giant&&!S.vision.shards);
  }
  await shot('konec');
}
