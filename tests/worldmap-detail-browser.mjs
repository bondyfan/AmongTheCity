// Run through worldmap-layers-browser.mjs with MAP_DETAIL=1.
import assert from 'node:assert/strict';

export async function checkDetail({page,wait,shot,setView,ready,touch}) {
  await ready();
  await wait(()=>!document.querySelector('.atc-toast'));
  const reopen = async label => {
    const before = await page.evaluate(()=>{
      const m = __atc.worldMap;
      return {zoom:m.zoom,pin:m.waypoint,visible:m._inView(m._px,m._pz),offset:[m.cx-m._px,m.cz-m._pz]};
    });
    assert.ok(Math.hypot(...before.offset)>50);
    await page.keyboard.press('Escape');
    await wait(()=>!__atc.worldMap.open);
    await page.keyboard.press('m');
    await ready();
    const after = await page.evaluate(()=>{
      const m = __atc.worldMap;
      return {zoom:m.zoom,pin:m.waypoint,offset:[m.cx-m._px,m.cz-m._pz]};
    });
    console.log('reopen',label,before.visible,after);
    assert.deepEqual(after.offset,[0,0]);
    assert.deepEqual(after.pin,before.pin);
    assert.equal(after.zoom,before.zoom);
    return before.visible;
  };
  const check = async (label,x,z,w) => {
    await setView(x,z,w);
    const info = await page.evaluate(()=>{
      const m = __atc.worldMap, detail = m.detailTiles;
      const sum = k => detail.packs.reduce((n,r)=>n+(r.data.paths.get(k)??[]).reduce((a,b)=>a+b.count,0),0);
      return {x:m.cx,z:m.cz,tiles:detail.entries.size,failed:detail.failed,blocks:sum('buildings'),
        streets:sum('residential'),labels:m._stN,remote:detail.packs.every(r=>r.tile.state===0),
        player:[m._px,m._pz],sample:m._stRoad.slice(0,Math.min(m._stN,4)).map(r=>r?.n)};
    });
    console.log(label,info);
    assert.ok(Math.hypot(info.x-x,info.z-z)<2);
    assert.equal(info.failed,0);
    assert.ok(Math.hypot(...info.player)<600);
    if (w>20000) assert.equal(info.tiles,0);
    else {
      assert.ok(info.blocks && info.streets);
      if (x<0 || x>50000) assert.ok(info.remote && info.labels);
    }
    await shot(label);
  };
  await shot('pardubice');
  const box = await page.locator('#atc-map .atc-map-body canvas').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.64,box.y+box.height*.4,{steps:4});
  await page.mouse.up();
  await ready();
  assert.equal(await reopen('pan'),true);
  await setView(300,-1200,6000);
  const pins = () => page.evaluate(()=>{
    const m=__atc.worldMap;
    return m.poi.pins.slice(0,m.poi.count).map(p=>p.place.kind);
  });
  const kinds = await pins();
  console.log('Pardubice pins',kinds);
  await shot('znacky');
  assert.ok(kinds.includes('fuel'));
  for (const [kind,x,z] of [['cemetery',-1714.6,-1123.9],['butcher',44,-1453.5]]) {
    await setView(x,z,1350);
    await shot(kind);
    assert.ok((await pins()).includes(kind),kind);
    const rect=await page.locator('#atc-map .atc-map-body canvas').boundingBox();
    const click = () => touch ? page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2)
      : page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
    await click();
    await wait(([x,z])=>__atc.worldMap.waypoint?.x===x && __atc.worldMap.waypoint?.z===z,[x,z]);
    if (kind==='butcher') {
      await click();
      await wait(()=>!__atc.worldMap.waypoint && __atc.worldMap.detail.hidden);
    }
  }
  await check('sezemice',8900,-5200,17600);
  await check('kraj',23000,-5000,35000);
  assert.ok(await page.evaluate(()=>__atc.worldMap._regionalRoads));
  await check('praha',-95639,-6202,4100);
  const search = page.locator('#map-search');
  const options = page.locator('#map-search-results [role=option]');
  const query = async (q,name) => {
    await search.fill(q);
    await wait(name=>document.querySelector('#map-search-results [role=option]')?.innerText.includes(name)
      && document.querySelector('.map-search-status').innerText.includes('navigac'),name);
    console.log('first hit',q,await options.first().innerText());
  };
  await query('praha','Praha');
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>__atc.worldMap.open && !__atc.worldMap.waypoint));
  await query('praha vaclavske nam','Václavské náměstí');
  await shot('vyhledavani');
  if (touch) await options.first().tap();
  else await page.keyboard.press('Enter');
  await ready();
  assert.ok(await page.evaluate(()=>{
    const m=__atc.worldMap;
    return Math.hypot(m.cx+95161,m.cz+5470)<2 && m.waypoint?.x===m.cx && m._stN>0;
  }));
  await shot('vaclavske-namesti');
  await query('ostrava','Ostrava');
  await options.first().click();
  await wait(()=>__atc.worldMap.waypoint?.x===181765);
  await check('ostrava',181765,21835,2500);
  await wait(()=>{
    const n=__atc.navigation, end=n?.route?.at(-1);
    return end && n.destination?.x===181765 && !n.partial && n.coarseFrom===-1 &&
      Math.hypot(end[0]-181765,end[1]-21835)<100;
  },null,150000);
  console.log('Pardubice – Ostrava',await page.evaluate(()=>{
    const n=__atc.navigation;
    return {start:n.route[0],end:n.route.at(-1),distance:n.remainingM,points:n.route.length,partial:n.partial};
  }));
  await wait(()=>document.querySelector('.atc-map-trip').textContent.includes('264,8 km'));
  const trip = page.locator('.atc-map-trip');
  if (touch) await trip.tap(); else await trip.click();
  await ready();
  assert.ok(await page.evaluate(()=>__atc.navigation.route.every(([x,z])=>__atc.worldMap._inView(x,z))));
  await shot('trasa');
  await setView(181765,21835,2800);
  await shot('cil');
  assert.equal(await reopen('ostrava'),false);
  await shot('navrat');
  await page.keyboard.press('Escape');
  await wait(()=>!__atc.worldMap.open);
  assert.ok(await page.evaluate(()=>__atc.worldMap.detailTiles.entries.size===0));
}
