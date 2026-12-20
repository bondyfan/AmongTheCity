import * as THREE from 'three';
import { makeCarMesh } from '../vehicles.js';

// Keep the preview out of traffic, collisions and networking. Render one
// real mesh only when the selection or angle changes, with no second loop.
export function previewCar() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(960, 512, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D náhled vozu, otáčení tahem nebo šipkami');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 960 / 512, .1, 50);
  const sun = new THREE.DirectionalLight(0xfff6e8, 2.5);
  sun.position.set(-4, 6, -5);
  const rim = new THREE.DirectionalLight(0xe1f2ff, 2);
  rim.position.set(1, 4, 4);
  scene.add(sun, rim, new THREE.HemisphereLight(0xf1f6ff,0xa9b8cb,1.3));
  let model, pointer, start, angle = -.91;
  const draw = () => {
    camera.position.set(Math.sin(angle)*7.1, 2.35, -Math.cos(angle)*7.1);
    camera.lookAt(0, .73, 0);
    renderer.render(scene, camera);
  };
  canvas.onpointerdown = e => {
    start = e.clientX;
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
  };
  canvas.onpointermove = e => {
    if (e.pointerId !== pointer) return;
    angle += (e.clientX-start)*.012;
    start = e.clientX;
    draw();
  };
  canvas.onlostpointercapture = canvas.onpointercancel = () => { pointer = null; };
  canvas.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    angle += e.key === 'ArrowLeft' ? -.35 : .35;
    draw();
  };
  return {
    canvas,
    select(kind, color, look) {
      if (model) scene.remove(model);
      model = makeCarMesh(color, kind, look).group;
      scene.add(model);
      draw();
    },
    dispose() {
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
