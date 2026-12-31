// Optional --drift checks inside test-drive-browser.mjs, after the dealer
// hands over the actual car. Use the live game loop and its normal camera.
import assert from 'node:assert/strict';

export async function checkTrialDrift(page, kind, check, shot) {
  await check();
  for (const earlyGas of [false, true]) {
    try {
      if (earlyGas) {
        await page.evaluate(async () => {
          const { input, game } = __atc;
          input.keys.add('KeyW');
          // Put the two inputs on consecutive physics frames.
          for (let i = 0; i < 10 && !game.car.speed; i++) await new Promise(requestAnimationFrame);
          if (!game.car.speed) throw Error('Throttle did not move the car');
          input.keys.add('Space');
        });
      } else {
        await page.keyboard.down('Space');
        await page.keyboard.down('w');
      }
      await page.waitForFunction(() => __atc.game.car._drift?.burn &&
        __atc.scene.getObjectByName('drift-tyre-smoke')?.geometry.instanceCount > 60, null, { timeout: 10000 });
      const state = await page.evaluate(async () => {
        const { offroadWheels } = await import('/js/offroad-contact.js');
        const { climate } = await import('/js/climate.js');
        const c = __atc.game.car, m = __atc.scene.getObjectByName('drift-tyre-smoke');
        return { kind: c.kind, loan: c.testDrive, wet: climate.wet, speed: c.vGround,
          tyres: offroadWheels(c).map(p => p.grounded && !p.loose && p.treadSpeed),
          visible: m.visible && m.geometry.userData.smokeList?.length > 0 };
      });
      assert.deepEqual(state, { kind, loan: 'loan', wet: 0, speed: 0, tyres: [0, 0, 21, 21], visible: true });
      await shot(kind + (earlyGas ? '-gas-first' : '-burnout'));
    } finally {
      await page.keyboard.up('w');
      await page.keyboard.up('Space');
    }
    await page.waitForFunction(() => !__atc.scene.getObjectByName('drift-tyre-smoke')?.visible);
  }

  for (const [s, side] of [[565, 1], [797, -1]]) {
    await check();
    await page.evaluate(async s => {
      const { parkMotion } = await import('/js/carcontrol.js');
      const { world, game } = __atc, c = game.car, q = world.circuit.course.point(s);
      const x = course.SITE.x + q.x, z = course.SITE.z + q.z;
      parkMotion(c);
      Object.assign(c, { x, z, y: world.surfaceY(x, z).y, heading: Math.atan2(-q.nz, q.nx) });
    }, s);
    await page.waitForFunction(() => __atc.game.car._ride?.x === __atc.game.car.x);
    // Release the handbrake and steering by distance, independent of FPS.
    const result = await page.evaluate(async ([s, side]) => {
      const { world, game, input } = __atc, c = game.car, keys = input.keys;
      const turn = side > 0 ? 'KeyD' : 'KeyA';
      c.speed = 19;
      keys.add(turn); keys.add('Space'); keys.add('KeyW');
      let helped = false, boost = false, worst = 0, advance = 0;
      const start = performance.now();
      try {
        while (advance < 40 && !boost && performance.now() - start < 12000) {
          await new Promise(requestAnimationFrame);
          const p = world.circuit.course.project(c.x - course.SITE.x, c.z - course.SITE.z);
          advance = p.s - s;
          if (advance > 2.7) keys.delete('Space');
          if (advance > 8) keys.delete(turn);
          worst = Math.max(worst, p.distance);
          helped ||= c._driftRoad?.help > 0 && side * c._driftRoad.accel > 0;
          boost ||= c.driftBoost > 0;
        }
        return { helped, boost, worst, advance, loan: c.testDrive };
      } finally {
        keys.delete(turn); keys.delete('Space');
      }
    }, [s, side]);
    console.log('Drift', kind, side, result);
    try {
      await shot(kind + (side > 0 ? '-right' : '-left'));
    } finally { await page.keyboard.up('w'); }
    assert.ok(result.helped && result.boost && result.advance > 15 && result.worst < 4 && result.loan === 'loan');
    await page.keyboard.press('r');
    await page.waitForFunction(() => Math.abs(__atc.game.car.x - course.START.x) < 1);
  }
}
