// Runs in the gated social-game browser, before the world is instantiated.
import assert from 'node:assert/strict';

export async function checkMenuFilm(page,folder) {
  const video=page.locator('#atc-menu video.atc-menu-film');
  assert.equal(await page.locator('#atc-menu canvas').count(),0);
  await page.waitForFunction(()=>document.querySelector('.atc-menu-film')?.currentTime>.25);
  const frame=()=>video.evaluate(v=>{
    const canvas=document.createElement('canvas');
    canvas.width=48; canvas.height=27;
    const c=canvas.getContext('2d');
    c.drawImage(v,0,0,48,27);
    const rgb=c.getImageData(0,0,48,27).data;
    let checksum=0;
    for(const n of rgb) checksum=(Math.imul(checksum,31)+n)>>>0;
    const {width,height}=v.getBoundingClientRect();
    return {t:v.currentTime,checksum,width,height,opacity:getComputedStyle(v).opacity,
      presented:v.getVideoPlaybackQuality().totalVideoFrames,duration:v.duration,source:new URL(v.currentSrc).pathname};
  });
  const first=await frame();
  assert.ok(first.width>0 && first.height>0 && first.opacity==='1');
  const screenshot=async name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:86});
  await screenshot('menu-pardubice');
  await page.waitForFunction(t=>document.querySelector('.atc-menu-film').currentTime>t+.6,first.t);
  const second=await frame();
  assert.notEqual(first.checksum,second.checksum);
  await page.getByLabel('Pozastavit video',{exact:true}).click();
  assert.ok(await video.evaluate(v=>v.paused));
  for (const [width,height] of [[390,844],[844,390],[1280,800]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.getElementById('atc-menu').scrollTop=0);
    await screenshot('menu-'+width);
    assert.ok(await page.locator('#atc-menu').evaluate(m=>m.scrollWidth<=m.clientWidth+1));
  }
  await page.getByLabel('Přehrát video',{exact:true}).click();
  await page.locator('.atc-film-place b').getByText('Praha').waitFor();
  await page.waitForFunction(()=>document.querySelector('.atc-menu-film').currentTime>9.3);
  const night=await frame();
  assert.notEqual(second.checksum,night.checksum);
  await screenshot('menu-praha');
  console.log('Film',JSON.stringify({first,second,night}));
}
