import { NoToneMapping } from 'three';
import ui from './suite.html?raw';
import styles from './suite.css?raw';
import { createRoom } from './room.js';
import { outside } from './backdrop.js';

async function readBank(signal) {
  const files = ['occlusion1','occlusion2','skin1','skin2','rig1','guestRig1','mix1','voices'];
  const entries = await Promise.all(files.map(async name=>{
    const response = await fetch(new URL(`./${name}.bin`,import.meta.url),{signal});
    if (!response.ok) throw Error(`Room asset ${name} unavailable`);
    return [name,await response.arrayBuffer()];
  }));
  return Object.fromEntries(entries);
}

function release(scene) {
  const resources = new Set();
  scene.traverse(obj=>{
    if (obj.isInstancedMesh) resources.add(obj);
    if (obj.geometry) resources.add(obj.geometry);
    for(const material of [obj.material].flat()) {
      if (!material) continue;
      resources.add(material);
      for(const value of Object.values(material)) if(value?.isTexture) resources.add(value);
      for(const uniform of Object.values(material.uniforms ?? {}))
        if(uniform.value?.isTexture && !uniform.value.isRenderTargetTexture) resources.add(uniform.value);
    }
  });
  for (const item of resources) item.dispose();
  scene.clear();
}

export async function loadRoom(options) {
  const {renderer,shadow,cleanup,listen,signal,settings,graph,close} = options;
  const [assets,lobby] = await Promise.all([readBank(signal),
    options.group ? import('./salon.js') : null]);
  if (signal.aborted) return;
  const canvas = renderer.domElement, parent = canvas.parentNode;
  const tone = renderer.toneMapping, auto = renderer.autoClear;
  const root = document.createElement('div');
  root.className='suite walking';
  root.innerHTML = ui+'<button id="leave">Odejít na ulici</button>';
  const css = document.createElement('style');
  css.textContent = styles;
  shadow.replaceChildren(css,root);
  const $ = sel=>root.querySelector(sel);
  const leave = $('#leave');
  leave.onclick = close;
  cleanup(()=>{
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone;
    renderer.autoClear = auto;
    renderer.clear();
    parent.append(canvas);
  });
  renderer.toneMapping = NoToneMapping;
  $('#film').append(canvas);
  let bus;
  if (graph) {
    const {ctx} = graph;
    const output = ctx.createGain();
    output.gain.value = settings().volume ?? .8;
    output.connect(ctx.destination);
    bus={ctx,output};
    cleanup(()=>output.disconnect());
    listen(document,'visibilitychange',()=>{
      output.gain.value = document.hidden ? 0 : settings().volume ?? .8;
    });
  }
  function outsidePanel(panel,opener,dismiss) {
    outside(root,el=>!!el && !panel.hidden && !panel.contains(el) && !opener.contains(el),dismiss,signal);
  }
  const room = createRoom({...options,assets,root,release,bus,outsidePanel,
    salon:lobby?.createSalon,low:settings().resScale<1});
  const choice = $('#choice');
  outside(choice,el=>el===choice,room.dismissChoice,signal);
  root.tabIndex=-1;
  root.focus({preventScroll:true});
  return room;
}
