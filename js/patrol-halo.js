import * as THREE from 'three';

// A small camera-facing halo on the active half of the lightbar. Depth
// testing keeps it behind buildings. The texture and material are shared,
// including between patrols that switch their sirens on at different times.
let halo, redHalo;
function optics(red) {
  if (red && redHalo) return redHalo;
  if (red) {
    redHalo = optics(false).clone();
    redHalo.color.setHex(0xff3034);
    return redHalo;
  }
  if (halo) return halo;
  const n = 64;
  const pixels = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = 2 * ((i % n) + .5) / n - 1;
    const y = 2 * (Math.floor(i / n) + .5) / n - 1;
    const rsq = x*x + y*y;
    const alpha = .63*Math.exp(-32*rsq) + .37*Math.exp(-5*rsq);
    pixels.fill(255, 4*i, 4*i+3);
    pixels[4*i+3] = Math.round(255*alpha*Math.min(1, Math.max(0, 4-4*rsq)));
  }
  const map = new THREE.DataTexture(pixels, n, n);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  halo = new THREE.SpriteMaterial({
    color: 0x397dff, map, blending: THREE.AdditiveBlending, transparent: true,
    depthWrite: false, toneMapped: false,
  });
  return halo;
}

export function syncPatrolHalo(bar) {
  if (!bar.st) {
    if (bar.glow) bar.glow.visible = false;
    return;
  }
  const lamp = bar.st === 1 ? bar.l : bar.r;
  if (!lamp?.isMesh || !lamp.parent || lamp.parent !== bar.l.parent) return;
  if (!bar.glow) {
    bar.glow = new THREE.Sprite(optics());
    bar.glow.name = 'Patrol beacon';
    bar.glow.scale.set(bar.redLeft ? 1.36 : 1.76, bar.redLeft ? .79 : 1.24, 1);
    bar.glow.raycast = () => {};
    lamp.parent.add(bar.glow);
  }
  bar.glow.material = optics(bar.redLeft && bar.st === 1);
  bar.glow.position.copy(lamp.position);
  bar.glow.position.y += bar.redLeft ? .013 : .036;
  bar.glow.visible = true;
}
