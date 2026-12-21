import * as THREE from 'three';

// Fit a physical fascia to the existing sign. Keep the name from the model.
// A 4:1 wordmark stretched across the entire 10 m frontage is hard to read.
export function fascia(parent, e, plan) {
  const panel = document.createElement('canvas');
  panel.width = 2048;
  panel.height = 128;
  const g = panel.getContext('2d');
  if (!g || !plan.sign?.label) return;
  const bg = g.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#1c2021');
  bg.addColorStop(0.72, '#302f2e');
  bg.addColorStop(1, '#181917');
  g.fillStyle = bg;
  g.fillRect(0, 0, 2048, 128);
  g.fillStyle = '#be9764';
  g.fillRect(5, 6, 2038, 3);
  g.fillRect(5, 121, 2038, 3);
  g.font = '600 82px Arial, sans-serif';
  g.textAlign = 'center';
  g.letterSpacing = '23px';
  g.shadowColor = '#080a09';
  g.shadowBlur = 3;
  g.shadowOffsetY = 4;
  g.fillStyle = '#fff4dd';
  g.fillText(plan.sign.label, 1024, 87, 1570);
  const end = (2048 - g.measureText(plan.sign.label).width) / 2 - 52;
  g.fillStyle = '#b59462';
  for (let i = 0; i < 2; i++) {
    g.fillRect(41, 63, end - 41, 3);
    g.translate(end, 64);
    g.rotate(Math.PI / 4);
    g.fillRect(-10, -10, 20, 20);
    g.setTransform(-1, 0, 0, 1, 2048, 0);
  }
  const map = new THREE.CanvasTexture(panel);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(e.len * 0.88, 0.63), material);
  const [x, z] = e.point(e.len / 2, -0.25);
  board.position.set(x, e.y + 3.146, z);
  board.rotation.y = e.yaw + Math.PI;
  parent.add(board);
}
