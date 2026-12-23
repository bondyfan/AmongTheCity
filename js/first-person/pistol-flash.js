import * as THREE from 'three';

// Axis +Y follows the visual tracer. A short hot core opens into uneven,
// translucent lobes ahead of the muzzle. No random calls in the shot path.
export function pistolFlash() {
  const steps = 64, position = [], color = [], indices = [];
  const rings = [
    // radius, distance, RGB in linear light and opacity
    [0, .002, 1, .84, .54, 1],
    [.008, .029, 1, .66, .22, .76],
    [.015, .062, 1, .44, .092, .19],
    [.022, .088, 1, .32, .04, .047],
    [.031, .125, 1, .21, .018, .006],
    [.042, .154, 1, .15, .009, 0],
  ];
  for (const [j, [radius, length, r, g, b, alpha]] of rings.entries()) {
    for (let i = 0; i < steps; i++) {
      const t = i * 2 * Math.PI / steps;
      const tip = .55 * Math.cos(5 * t) + .28 * Math.sin(8 * t) + .17 * Math.cos(13 * t);
      const lobe = 1 + .085 * j * tip;
      position.push(radius * Math.cos(t) * lobe, length * (1 + .26 * tip), radius * Math.sin(t) * lobe);
      color.push(r, g, b, alpha);
      if (!j) continue;
      const a = i + steps * (j - 1), next = (i + 1) % steps + steps * (j - 1);
      indices.push(a, a + steps, next + steps, a, next + steps, next);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geo.setIndex(indices);
  return geo;
}

export function pistolCase() {
  const profile = [
    [0, -9.5], [4.6, -9.5], [5, -9.2], [5, -8.3], [4.1, -8], [4.1, -7.3],
    [5, -6.5], [4.7, 9.5], [4.1, 9.5], [4, -5], [0, -5],
  ].map(([x, y]) => new THREE.Vector2(x * .001, y * .001));
  const geo = new THREE.LatheGeometry(profile, 20);
  const color = [];
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const j = i % profile.length;
    const glint = Math.max(0, geo.attributes.normal.getX(i)) ** 9;
    const k = j > 7 ? .014 : (.12 + glint * .6) * (j === 4 || j === 5 ? .4 : 1);
    color.push(k, k * .57, k * .16, 1);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return geo;
}
