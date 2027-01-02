// Run through three-webgpu-benchmark.mjs --switch for its offline game and clean browser.
import assert from 'node:assert/strict';

export async function checkSwitch(page,ready) {
  const selector=page.locator('select[name="threeRevision"]');
  const reload=page.locator('#atc-three-reload');
  const gear=page.locator('#atc-gear');
  for(const [revision,next] of [['160','188'], ['188','160'], ['160',null]]) {
    const info=await page.evaluate(async () => {
      const device=deviceForGame();
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || device.adapterInfo.isFallbackAdapter)
        throw Error('Expected hardware WebGPU');
      await device.queue.onSubmittedWorkDone();
      const T=await import('/libs/three.module.js');
      const {GLTFLoader}=await import('/libs/GLTFLoader.js');
      const {mergeGeometries}=await import('/libs/BufferGeometryUtils.js');
      if(!(__atc.scene instanceof T.Scene) || !(new GLTFLoader() instanceof T.Loader) ||
         !(mergeGeometries([new T.BoxGeometry()]) instanceof T.BufferGeometry))
        throw Error('Mismatched Three.js modules');
      const resources=performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname);
      return {revision:T.REVISION, api:__atc.graphicsApi, gpu:device.adapterInfo.vendor,
        libraries:resources.filter(s=>/\/r(160|188)\/three\.module\.js$/.test(s)),
        saved:localStorage.getItem('atc-three-revision')};
    });
    console.log(info);
    assert.equal(info.revision,revision);
    assert.deepEqual(info.libraries,['/libs/r'+revision+'/three.module.js']);
    assert.equal(info.saved,next==='188'?null:revision);
    await page.waitForFunction(r=>document.querySelector('#fps-meter').textContent.includes('r'+r),revision);
    await gear.click();
    assert.equal(await selector.inputValue(),revision);
    assert.ok(await reload.isHidden());
    if(!next) break;
    await selector.selectOption(next);
    assert.ok(await reload.isVisible());
    await page.keyboard.press('Escape');
    await gear.click();
    assert.equal(await selector.inputValue(),revision);
    assert.ok(await reload.isHidden());
    await selector.selectOption(next);
    await Promise.all([page.waitForEvent('domcontentloaded',{timeout:90000}),reload.click()]);
    await ready();
  }
}
