// Browser check. From a running Vite page:
// await (await import('/tests/driver-water.mjs')).checkWipes()
// Sample a patch swept by the driver's blade alone. A black background keeps
// road traffic, rain particles and exposure changes out of the measurement.
import * as THREE from 'three';
import { cabinSpec } from '../js/vehicles.js';
import { windscreen } from '../js/driver-rain.js';

export function checkWipes(kind='octavia',slush=0) {
  const renderer=new THREE.WebGLRenderer();
  const target=new THREE.WebGLRenderTarget(384,384);
  const s=cabinSpec(kind), {mesh}=windscreen(s), u=mesh.material.uniforms;
  const scene=new THREE.Scene();
  scene.add(mesh);
  const reach=u.reach.value, up=new THREE.Vector3(0,s.roofY-s.scrY,s.hdrZ-s.cowlZ).normalize();
  const centre=new THREE.Vector3(-u.pane.value.y*.88+reach*.32,s.scrY,s.cowlZ)
    .addScaledVector(up,reach*(.36-.072));
  const size=reach*.04;
  const camera=new THREE.OrthographicCamera(-size,size,size,-size,.02,3);
  camera.up.copy(up);
  camera.position.copy(centre).add(u.normalIn.value);
  camera.lookAt(centre);
  // Don't borrow textures owned by the main renderer, or mutate shared uniforms.
  u.uCoverArea={value:new THREE.Vector4(0,0,0,0)};
  u.uCover={value:null};
  u.uCarSky={value:[0,1,2].map(()=>new THREE.Vector3(.55,.65,.75))};
  u.uCarNight={value:0};
  u.amount.value=1;
  u.slush.value=slush;
  renderer.setRenderTarget(target);
  function frame(cycle,phase) {
    u.cycle.value=cycle;
    u.phase.value=phase;
    renderer.render(scene,camera);
    const buf=new Uint8Array(target.width*target.height*4);
    renderer.readRenderTargetPixels(target,0,0,target.width,target.height,buf);
    const bright=new Set();
    for(let i=0;i<buf.length;i+=4) if(buf[i+1]>47) bright.add(i);
    return bright;
  }
  function overlap(a,b) {
    let count=0;
    for(const i of a)if(b.has(i))count++;
    return count/a.size;
  }
  try {
    const results=[];
    for(const low of [0,1]){
      u.low.value=low;
      const before=frame(5,.96);
      const continuity=overlap(before,frame(6,.01));
      const out=frame(6,.174), back=frame(6,.467);
      // A tenth of a cycle later, the same pane should still be clear.
      const wakeOut=frame(6,.25), wakeBack=frame(6,.57);
      const after=frame(6,.96), next=frame(7,.96);
      const repeat=Math.max(overlap(before,after),overlap(after,next));
      const sample={kind,slush,low,wakeOut:wakeOut.size,wakeBack:wakeBack.size,before:before.size,continuity,out:out.size,back:back.size,
        after:after.size,next:next.size,repeat};
      if(Math.min(before.size,after.size,next.size)<100 || continuity<.55 || repeat>.38 ||
          Math.max(out.size,back.size,wakeOut.size,wakeBack.size)>.30*before.size) throw new Error(JSON.stringify(sample));
      results.push(sample);
    }
    return results;
  } finally {
    target.dispose();
    mesh.material.dispose();
    mesh.geometry.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
