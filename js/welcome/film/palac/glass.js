import { Color, Float32BufferAttribute } from 'three';
import { K } from '../../../landmarkskit.js';
import { landmarkMaterial } from '../../../landmarksmat.js';

// Use the city's WebGPU window finish on the actual frontage. Its two
// ordinary passes share a single sheet with a cutout for the entrance.
export function glaze({root, materials}) {
  const shell = root.getObjectByName('Plášť');
  const front = shell?.children.find(m => m.material === materials.streetGlass);
  const back = shell?.children.find(m => m.material === materials.streetBack);
  if (!front || !back || back.geometry !== front.geometry) return () => {};
  const original = front.geometry, saved = front.material, visible = back.visible;
  const position = original.attributes.position;
  if (!position?.count || position.count % 4 || !original.attributes.color) return () => {};
  const glass = original.clone();
  glass.setAttribute('position', position);
  glass.computeVertexNormals();
  const style = [], panes = [];
  const sill = new Color(0x364f62), sky = new Color(0x678699);
  const tint = new Color();
  for (let i=0; i<position.count; i+=4) {
    const width = Math.hypot(position.getX(i+1)-position.getX(i), position.getZ(i+1)-position.getZ(i));
    const height = position.getY(i+2)-position.getY(i);
    const x = Math.max(1,Math.round(width/1.85))/8;
    const y = Math.max(1,Math.round(height/2))/8;
    const foyer = position.getY(i)<3.54;
    panes.push(0,0,x,0,x,y,0,y);
    for (let j=i; j<i+4; j++) {
      // The landmark pass adds the warm shop spill only after dusk.
      // Keep the taller crown cool against the reflected street.
      const high = Math.min(1,Math.max(0,position.getY(j)/14.55));
      tint.copy(sill).lerp(sky,high);
      style.push(K.glassDark/16,foyer ? .045+.12*high : .012);
      glass.attributes.color.setXYZ(j,tint.r,tint.g,tint.b);
    }
  }
  glass.setAttribute('uv',new Float32BufferAttribute(style,2));
  glass.setAttribute('uv1',new Float32BufferAttribute(panes,2));
  const source = landmarkMaterial(), finish = source.clone();
  finish.customProgramCacheKey = source.customProgramCacheKey;
  finish.transparent = true;
  finish.depthWrite = false;
  finish.opacity = .74;
  // The pane shader already samples the city. Do not start two extra
  // offscreen street renders in the original material's draw hook.
  const previous = front.onBeforeRender;
  const singlePass = () => {};
  front.onBeforeRender = singlePass;
  front.geometry = glass;
  front.material = finish;
  back.visible = false;
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    if (front.onBeforeRender === singlePass) front.onBeforeRender = previous;
    if (front.geometry === glass) front.geometry = original;
    if (front.material === finish) front.material = saved;
    if (back.material === materials.streetBack) back.visible = visible;
    glass.dispose();
    finish.dispose();
  };
}
