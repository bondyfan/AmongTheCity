// MP_DAY=1 with the two-client runner in game.mjs.
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function voteDay(a, b, output) {
  const vote = p => p.locator('dialog.atc-vote');
  const read = p => p.evaluate(async () => ({
    minute: __atc.tod * 1440,
    season: (await import('/js/settings.js')).climateSettings().season,
    snow: (await import('/js/climate.js')).climate.snow,
  }));
  const closed = () => Promise.all([a,b].map(p => vote(p).waitFor({ state: 'detached' })));
  await a.locator('#atc-gear').click();
  await a.locator('.atc-set-tab').filter({ hasText: 'Dev' }).click();
  assert.equal(await b.locator('#atc-dev-day').count(), 0);
  const dev = a.locator('#atc-dev-day');
  await dev.getByLabel('Hodiny').selectOption({ label: '15' });
  await dev.getByLabel('Minuty').selectOption({ label: '37' });
  await dev.getByLabel('Navrhované roční období').selectOption('summer');
  await a.screenshot({path:join(output,'navrh.jpg')});
  assert.equal(await vote(b).count(), 0);
  await dev.getByText('Navrhnout čas').click();
  await vote(b).waitFor();
  assert.match(await vote(b).innerText(), /15:37/);
  assert.match(await vote(a).innerText(), /1 z 2/);
  await b.screenshot({ path:join(output,'hlasovani.jpg') });
  assert.match(await vote(b).innerText(), /Zbývá ([1-9]|[12]\d|30) s/);
  const box = await vote(b).locator('strong').boundingBox();
  await b.mouse.move(box.x+10,box.y+10);
  await b.mouse.down();
  await b.mouse.move(10,10,{steps:5});
  await b.mouse.up();
  assert.ok(await vote(b).isVisible());
  for (const type of ['pointerdown','pointercancel','pointerup'])
    await vote(b).dispatchEvent(type,{ pointerId:23, button:0, isPrimary:true, clientX:10, clientY:10 });
  assert.ok(await vote(b).isVisible());
  await vote(b).getByText('Souhlasím').click();
  await closed();
  console.log('Time approved', await Promise.all([a,b].map(read)));
  const season = async () => {
    await dev.getByText('Navrhnout období').click();
    await vote(b).waitFor();
    assert.match(await vote(b).innerText(), /Léto/);
  };
  for (const reject of [() => b.keyboard.press('Escape'), () => b.mouse.click(10,10),
                        () => vote(b).getByText('Odmítnout').click()]) {
    await season();
    console.log('Reject via', String(reject));
    await reject();
    await closed();
    assert.equal((await read(a)).season, 'auto');
    assert.equal((await read(b)).season, 'auto');
  }
  await season();
  await vote(b).getByText('Souhlasím').click();
  await closed();
  await a.keyboard.press('Escape');
  await Promise.all([a,b].map(p => p.waitForFunction(() => __atc.tod*1440 >= 937 && __atc.tod*1440 < 1000)));
  const pair = await Promise.all([a,b].map(read));
  console.log('Synchronized pair', pair);
  assert.ok(Math.abs(pair[0].minute - pair[1].minute) < 1);
  for (const state of pair) {
    assert.equal(state.season, 'summer');
    assert.equal(state.snow, 0);
  }
  assert.equal(!!(await b.evaluate(() => __atc.combat.stance)), false, 'no punch through dialog');
  await Promise.all([a,b].map((p,i) => p.screenshot({ path:join(output,'leto-'+i+'.jpg') })));
}
