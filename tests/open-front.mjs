import assert from 'node:assert/strict';

export function frontPlayer(m,d=1.35) {
  const e=m.plan.entrance, xs=m.f.o.map(q=>q[0]), zs=m.f.o.map(q=>q[1]);
  m.bb??={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  return {pos:{x:e.x+e.nx*d,z:e.z+e.nz*d},y:m.plan.floors[0].y};
}

export function openFront(m) {
  const player=frontPlayer(m);
  assert.ok(m.frontDoor?.use(player,[]),String(m.plan.id));
  m.frontDoor.step(.5,player,[]);
  assert.equal(m.frontDoor.travel,1);
}

export async function enterFront(page,id) {
  await page.waitForFunction(id=>__atc.interiors.visit.nearFront(__atc.player)?.model.f._id===id,id);
  if (!await page.evaluate(id=>__atc.interiors.models.get(id).frontDoor.open,id)) await page.keyboard.press('f');
  await page.waitForFunction(id=>__atc.interiors.models.get(id).frontDoor.travel===1,id);
}
