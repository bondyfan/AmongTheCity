// The same in-flight information channel on every seat back. One texture
// upload per change of the displayed percentage or belt sign, one draw.
import * as T from 'three';
import { AIRLINER, SEATS } from './airliner-layout.js';
import { ROUTES } from './flight-trip.js';

export function screens(parent) {
  const panel = document.createElement('canvas');
  panel.width = 384;
  panel.height = 216;
  const g = panel.getContext('2d');
  const map = new T.CanvasTexture(panel);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const screens = new T.InstancedMesh(
    new T.PlaneGeometry(0.348, 0.198),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
    SEATS.length
  );
  const m = new T.Matrix4();
  SEATS.forEach((s, i) => screens.setMatrixAt(i, m.makeTranslation(s.x, AIRLINER.floorY + 1.048, s.z + 0.321)));
  parent.add(screens);
  let prev;
  return {
    update(trip, free, progress) {
      const r = ROUTES[trip.dir];
      screens.visible = !!r;
      if (!r) return;
      const pct = Math.floor(progress * 100);
      const key = r.no + ':' + pct + ':' + free;
      if (key === prev) return;
      prev = key;
      const sky = g.createLinearGradient(0, 0, 350, 240);
      sky.addColorStop(0, '#1b4360');
      sky.addColorStop(1, '#0c182d');
      g.fillStyle = sky;
      g.fillRect(0, 0, 384, 216);
      g.font = 'bold 20px system-ui';
      g.fillStyle = '#78d9dc';
      g.fillText('ATC AIR', 19, 33);
      g.fillStyle = '#dce7f1';
      g.fillText(r.no, 271, 33);
      g.font = 'bold 36px system-ui';
      g.fillText(r.from, 18, 98);
      g.fillText(r.to, 286, 98);
      const arc = (t) => [53 + 278 * t, 126 - 188 * t * (1 - t)];
      g.lineWidth = 3;
      g.strokeStyle = '#89b1bb';
      g.beginPath();
      g.moveTo(...arc(0));
      g.quadraticCurveTo(192, 32, ...arc(1));
      g.stroke();
      g.fillStyle = '#5be6d6';
      for (const k of [0, 1]) {
        g.beginPath();
        g.arc(...arc(k), 6, 0, 2 * Math.PI);
        g.fill();
      }
      const k = pct / 100;
      g.save();
      g.translate(...arc(k));
      g.rotate(Math.atan(((k - 0.5) * 376) / 278));
      g.fillStyle = '#ffffff';
      g.font = '34px system-ui';
      g.fillText('✈', -15, 12);
      g.restore();
      g.fillStyle = '#091a2b';
      g.fillRect(0, 156, 384, 60);
      g.font = 'bold 21px system-ui';
      g.fillStyle = free ? '#5be6d6' : '#ffce87';
      g.fillText(free ? 'Volný pohyb' : 'Připoutejte se', 19, 193);
      g.fillStyle = '#ecf2f7';
      g.fillText(pct + ' %', 288, 193);
      map.needsUpdate = true;
    },
    dispose() {
      screens.removeFromParent();
      screens.dispose();
      screens.geometry.dispose();
      screens.material.dispose();
      map.dispose();
    },
  };
}
