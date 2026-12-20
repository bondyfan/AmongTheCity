// MP_DEALER=1 with the project's local Worker game harness. Normal, isolated
// test accounts in the paid world. Only the walk is skipped in this test.
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function together(a,b,out) {
  for (const p of [a,b]) await p.waitForFunction(()=>__atc.net.remotes.size===1);
  const state = p => p.evaluate(()=>{
    const r=[...__atc.net.remotes.values()][0];
    const van=__atc.dealer.van ?? __atc.dealer.remote.get(r.uid);
    return {balance:__atc.wallet.money(),arms:__atc.footCombat.arms.snapshot(),
      screen:__atc.dealer.open,van:van?.root.position.toArray(),lift:van?.hatch.rotation.x,
      wire:r.state.van,visibleGun:r.state.gun?.[0],
      leaked:Object.keys(r.state).filter(k=>/inventory|wallet|money|guns|ammo|price|reserve|purchase|selection/i.test(k))};
  });
  const click=t=>a.getByRole('button',{name:t}).click();
  await a.keyboard.press('p');
  await click(/Zavolat/);
  await a.waitForFunction(()=>__atc.dealer.place);
  await click('Zavěsit');
  await b.waitForFunction(()=>__atc.dealer.remote.size===1);
  const place=await a.evaluate(()=>__atc.dealer.place);
  const first=await state(b);
  assert.deepEqual(first.van,(await state(a)).van);
  assert.deepEqual(first.wire,[place.x,place.y,place.z,place.h,0]);
  for (const [i,page] of [a,b].entries()) await page.evaluate(({place,i})=>{
    const A=__atc, h=place.h, c=Math.cos(h), s=Math.sin(h);
    const side=i ? 2 : 0, back=i ? 6 : 4;
    Object.assign(A.player.pos,{x:place.x+s*back+c*side,z:place.z+c*back-s*side});
    A.player.y=place.y;
    A.input.dragX=(A.cam().camYaw-h-(i ? .53 : 0))/.004;
    A.input.dragY=(.05-A.cam().camPitch)/.004;
  },{place,i});
  await a.waitForFunction(()=>__atc.dealer.valid());
  await a.keyboard.press('e');
  await a.waitForFunction(()=>__atc.dealer.ready);
  await b.waitForFunction(()=>[...__atc.dealer.remote.values()][0]?.hatch.rotation.x < -1.83);
  await b.screenshot({path:join(out,'10-svedek.jpg')});
  const other=await state(b);
  assert.equal(other.screen,false);
  assert.deepEqual(other.leaked,[]);
  assert.deepEqual(other.wire,[place.x,place.y,place.z,place.h,1]);
  await click(/Koupit za/);
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0]?.state.gun?.[0]===1 &&
    [...__atc.dealer.remote.values()][0]?.hatch.rotation.x===0);
  const buyer=await state(a),peer=await state(b);
  assert.equal(peer.balance,2500);
  assert.deepEqual(peer.arms,[]);
  assert.deepEqual(peer.leaked,[]);
  assert.equal(buyer.balance,1100);
  assert.deepEqual(buyer.arms,[{slot:1,rounds:12,reserve:72}]);
  await a.keyboard.press('p');
  await click('Zrušit schůzku');
  await b.waitForFunction(()=>!__atc.dealer.remote.size);
  console.log('dealer co-op',JSON.stringify({other,buyer,peer,removed:true}));
}
