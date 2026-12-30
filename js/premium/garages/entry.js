import * as T from 'three';
import { el } from '../../panel.js';
import { bar, button } from './hud.js';

// A temporary wayfinding sign at the actual street entrance. There is no
// parking collider, portal, or change to the building or its normal doors.
export function entrySign(ctx, home, enter) {
  const hint = bar('entry');
  const label = el('span', '', 'Soukromá garáž');
  const sub = el('small');
  label.append(sub);
  const action = button(window.matchMedia('(pointer:coarse)').matches ? 'Vstoupit' : 'Vstoupit · Enter', enter);
  hint.append(label, action);

  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#112030';
  g.fillRect(0, 0, 128, 128);
  g.lineWidth = 6;
  g.strokeStyle = '#ffb454';
  g.strokeRect(5, 5, 118, 118);
  g.fillStyle = '#ffb454';
  g.font = '900 89px Arial';
  g.textAlign = 'center';
  g.fillText('P', 64, 96);
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  const pin = new T.Mesh(new T.PlaneGeometry(.72,.72), new T.MeshBasicMaterial({ map }));
  pin.name = 'Soukromá garáž / vchod';
  ctx.scene.add(pin);
  function face() { pin.quaternion.copy(ctx.camera.quaternion); }
  return {
    home, face,
    update(d, ready, loading) {
      const floor = ctx.world.interiors?.models?.get(home.buildingId)?.plan.floors?.[0]?.y;
      const y = home.y ?? floor ?? ctx.world.surfaceY(home.x, home.z).y;
      pin.visible = d > 3 && Number.isFinite(y);
      if (pin.visible) pin.position.set(home.x, y + 2.45, home.z);
      const car = ctx.game.car;
      hint.hidden = !ready && !car && d < 5;
      action.hidden = !ready;
      action.disabled = loading;
      const desc = ready ? (loading ? 'Otevírám…' : home.address || home.name)
        : Math.ceil(d) + ' m' + (car ? ' · Zaparkuj a dojdi ke vchodu' : ' · Přijdi ke vchodu');
      if (sub.textContent !== desc) sub.textContent = desc;
    },
    dispose() {
      hint.remove();
      pin.removeFromParent();
      pin.geometry.dispose();
      pin.material.dispose();
      map.dispose();
    },
  };
}
