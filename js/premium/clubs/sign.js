import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { marks, palettes } from './model.js';

export function mountSign(root, lounge, club) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const g = canvas.getContext('2d');
  if (!g) return;
  const [ink, accent] = palettes[club.colors];
  g.fillStyle = ink;
  g.fillRect(0, 0, 768, 192);
  g.strokeStyle = g.fillStyle = accent;
  g.lineWidth = 5;
  g.strokeRect(9, 9, 750, 174);
  g.font = '96px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(marks[club.mark][0], 91, 94);
  g.textAlign = 'left';
  g.font = '700 26px system-ui';
  g.fillText('V I P    /    R E Z E R V A C E', 166, 57);
  g.fillStyle = '#fff';
  g.font = '800 56px system-ui';
  g.fillText(club.name, 163, 115, 565);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(new PlaneGeometry(3, .75), new MeshBasicMaterial({ map, toneMapped: false }));
  const [x, y, z, angle] = lounge.sign;
  mesh.name = 'Rezervace salonku';
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  root.add(mesh);
  return () => {
    mesh.removeFromParent();
    mesh.material.dispose();
    mesh.geometry.dispose();
    map.dispose();
  };
}

export function createSign() {
  let slot, parent, remove;
  function clear() {
    remove?.();
    remove = slot = parent = null;
  }
  return {
    clear,
    get mounted() { return !!parent; },
    update(clubs, lounge, booking) {
      const site = clubs?.near;
      const root = lounge && site?.p === lounge.site &&
        (lounge.floor ? site.floors[4].root : site.room);
      if (slot === booking && root === parent) return;
      clear();
      if (root) {
        remove = mountSign(root, lounge, booking.club);
        slot = booking;
        parent = root;
      }
    },
  };
}
