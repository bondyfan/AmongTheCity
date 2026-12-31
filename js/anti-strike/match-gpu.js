import * as T from 'three';

// The city and the arena use the same GPU pipelines, including contact
// shadows, skinning, hand poses, mipmaps, emission and final exposure.
// Keep an independent sun and weather while the real city clock advances.
export function matchFrame(scene,camera,{sun,hemi}) {
  const sunDir=sun.position.clone().normalize();
  const uniforms={
    uHorizon:{value:new T.Color(0xffe6c6)},uZenith:{value:new T.Color(0x429bdb)},
    uDay:{value:1},uCloudAmt:{value:.16},uStorm:{value:0},uTime:{value:0},
    uMiruSky:{value:0},uStars:{value:0},uAfter:{value:0},
  };
  const sky={sun,hemi,lightDir:sunDir,sunDir,sunI:sun.intensity,sunColor:sun.color,
    nightK:0,warm:.32,edgeFar:300,fogVis:180,exposure:.93,dome:{material:{uniforms}}};
  return {
    scene,camera,sky,renderer:{
      domElement:{width:1,height:1},toneMappingExposure:sky.exposure,
      shadowMap:{needsUpdate:true},info:{render:{frame:0}},
    },
    settings:{preset:'high',shadows:true,shadowRes:sun.shadow.mapSize.x,
      ao:true,bloom:true,rays:false,grass:false,trees:false},
    climate:{wet:0,snow:0,cloud:.1,fog:0,rain:0,flakes:0},
    grade:{lift:new T.Color(.001,.002,.003),gain:new T.Color(1.02,1,.98),sat:1.04,bloom:.32,vignette:.11},
    blur:0,vertical:0,flare:0,
  };
}

export function matchGPU(canvas,frame,signal) {
  let backend,disposed=false,failure,started=false;
  const fail=reason=>{
    if(disposed||failure)return;
    failure=reason??new Error('WebGPU');
    if(started)gpu.onError?.(failure);
  };
  const gpu={
    canvas,frames:0,
    get device(){return backend?.device;},
    get context(){return backend?.context;},
    get label(){return backend?.label;},
    async prepare(firstFrame,loading) {
      const {openRenderer}=await import('../webgpu/renderer.js');
      if(disposed||signal.aborted)return false;
      // Keep the last step for validation and completion of the first frame.
      const engine=await openRenderer(fail,canvas,(done,total)=>loading?.(Math.floor(100*done/(total+1))));
      if(disposed||signal.aborted){engine.dispose();return false;}
      backend=engine;
      const {device,context}=backend;
      // Also handle explicit destruction by the platform or a test.
      device.lost.then(fail);
      const config=context.getConfiguration?.();
      if(canvas.getContext('webgpu')!==context || !device || (config && config.device!==device))
        throw new Error('Aréna nemá vlastní aktivní zařízení WebGPU.');
      device.pushErrorScope('validation');
      let validation;
      try {
        firstFrame();
      } finally {
        validation=await device.popErrorScope();
      }
      if(disposed||signal.aborted)return false;
      await device.queue.onSubmittedWorkDone();
      if(disposed||signal.aborted)return false;
      if(failure||validation)throw failure||validation;
      if(!gpu.frames)throw new Error('První snímek arény chybí.');
      started=true;
      return true;
    },
    render() {
      if(!backend||disposed||failure||backend.pending.length>=2)return;
      backend.render(frame);
      gpu.frames++;
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      backend?.dispose();
      backend=null;
    },
  };
  return gpu;
}
