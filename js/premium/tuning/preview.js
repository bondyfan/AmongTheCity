import * as T from 'three';
import { makeCarMesh, makeCabinShell, kindOf } from '../../vehicles.js';
import { glassFor } from '../../driver-pose/glazing.js';
import { vertexLayout, geometryBuffers, ResourceCache } from '../../webgpu/geometry.js';
import { applyAppearance } from './appearance.js';
import { studio } from './studio.js';

const clear = {r:0,g:0,b:0,a:0};

export async function preview(canvas, signal, failed, viewChanged) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter || signal.aborted) throw Error('WebGPU');
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  const cache = new ResourceCache();
  let model, cockpit, release, msaa, depth, spans, atlas, floor, pending, observer, disposed = false;
  const parts = [];
  function cleanModel() {
    release?.();
    release = model = null;
    floor?.dispose();
    spans?.destroy();
    for (const part of parts) {
      part.buffer.destroy();
      part.texture?.destroy();
    }
    if (cockpit) {
      const {panel,seals}=cockpit.userData;
      panel.dispose();
      seals.geometry.dispose();
      seals.material.dispose();
      cockpit=null;
    }
    parts.length = 0;
    cache.dispose();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener('abort',dispose);
    observer?.disconnect();
    canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = null;
    canvas.onlostpointercapture = canvas.onpointercancel = canvas.onkeydown = null;
    delete canvas.dataset.api;
    cancelAnimationFrame(pending);
    cleanModel();
    msaa?.destroy();
    depth?.destroy();
    atlas?.destroy();
    context?.unconfigure();
    device.destroy();
  }
  function fail(error) {
    if (disposed || signal.aborted) return;
    dispose();
    failed(error);
  }
  if (signal.aborted) { dispose(); return; }
  signal.addEventListener('abort',dispose,{once:true});
  device.lost.then(fail);
  device.addEventListener('uncapturederror',e=>fail(e.error));
  try {
    context.configure({device,format,alphaMode:'premultiplied'});
    if (canvas.getContext('webgpu')!==context || (context.getConfiguration && context.getConfiguration()?.device!==device))
      throw Error('WebGPU');
    const module = device.createShaderModule({code:studio});
    const pipeline = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'vertex',buffers:[vertexLayout]},
      fragment:{module,entryPoint:'fragment',targets:[{format,blend:{
        color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
        alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},
      }}]},
      primitive:{cullMode:'back'},multisample:{count:4},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'},
    });
    if (disposed) return;
    const sampler = device.createSampler({minFilter:'linear',magFilter:'linear'});
    const usage = GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT;
    atlas = device.createTexture({size:[512,384],format:'rgba8unorm-srgb',usage});
    const sheet = document.createElement('canvas');
    sheet.width = 512;
    sheet.height = 384;
    const scene = new T.PerspectiveCamera(28,1,.04,45);
    scene.coordinateSystem = T.WebGPUCoordinateSystem;
    const matrix = new T.Matrix4();
    let angle, view, K, cab, openings, selected, pointer, last, lastPlate;

    function add(mesh, mode, inside=false) {
      let texture;
      if (mode===5) {
        const source=mesh.material.map.image;
        const size=[source.width,source.height];
        texture=device.createTexture({size,format:'rgba8unorm',usage});
        device.queue.copyExternalImageToTexture({source,flipY:true},{texture},size);
      }
      const buffer = device.createBuffer({size:176,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:[
        {binding:0,resource:{buffer}}, {binding:1,resource:(texture??atlas).createView()},
        {binding:2,resource:sampler}, {binding:3,resource:{buffer:spans}},
      ]});
      parts.push({mesh,mode,buffer,group,texture,inside,values:new Float32Array(44)});
    }

    function build(car) {
      cleanModel();
      lastPlate = null;
      K = kindOf(car.kind);
      model = makeCarMesh(car.color,car.kind,car.look).group;
      const st = model.userData.carState;
      if (!st) throw Error('Model vozu není připravený.');
      // Detached meshes never register in the city, its pools or physics.
      const shell = makeCabinShell({kind:car.kind,color:car.color,steer:0,mesh:model});
      cab = shell.userData.spec;
      const g = st.body.geometry;
      const windows = g.userData.panes && glassFor(g,cab);
      openings = windows?.count ?? 0;
      spans = device.createBuffer({size:windows?.spans.length ? windows.spans.byteLength : 64,
        usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      if (openings) device.queue.writeBuffer(spans,0,windows.spans);
      floor = new T.PlaneGeometry(K.wid*1.46,K.len*1.21);
      floor.rotateX(-Math.PI/2);
      add(new T.Mesh(floor,null),3);
      model.updateMatrixWorld(true);
      model.traverseVisible(o=>{ if (o.isMesh) add(o,o.geometry.attributes.cfx ? 0 : 1); });
      shell.updateMatrixWorld(true);
      shell.traverseVisible(o=>{ if (o.isMesh) add(o,2); });
      if (openings) add(new T.Mesh(windows.geo,null),4);
      setView('body');
    }

    function camera() {
      const w = canvas.width, h = canvas.height;
      scene.aspect = w/h;
      const a = scene.aspect;
      const pos = scene.position;
      scene.fov = 28;
      scene.near = .04;
      if (view==='cockpit') {
        // Only this angle needs the instrument faces, wheel badge and seals.
        if (!cockpit) {
          cockpit=makeCabinShell({...selected,steer:0,speed:0,mesh:model},true);
          cockpit.updateMatrixWorld(true);
          const {panel,badge}=cockpit.userData;
          cockpit.traverseVisible(o=>{
            if (o.isMesh) add(o,o===panel.mesh || o===badge ? 5 : 2,true);
          });
        }
        const wheel=cockpit.userData.steering.position;
        scene.fov=Math.min(94,Math.max(63,118/a));
        pos.set(wheel.x*.48,Math.min(cab.linerY-.09,cab.eyeY),cab.seatZ+.025);
        scene.lookAt(wheel.x*.39,cab.wheelY+.05,cab.dashZ);
      } else if (view==='seat') {
        if (cab.kind==='roadster') {
          // Look back from just above the centre display in the low coupe.
          scene.fov = Math.min(115,Math.max(78,123/a));
          scene.near = .21;
          pos.set(0,cab.linerY-.075,cab.dashZ+.18);
          scene.lookAt(0,cab.floorY+.37,cab.seatZ+.19);
        } else {
          scene.fov = Math.min(115,Math.max(66,104/a));
          pos.set(.03,cab.linerY-.16,cab.cowlZ+.08);
          scene.lookAt(-.11,cab.beltY-.04,cab.seatZ+.25);
        }
      } else if (view==='plate') {
        pos.set(0,K.plateR+.045,K.len/2+Math.max(1.05,1.67/a));
        scene.lookAt(0,K.plateR,K.len/2-.14);
      } else {
        const d = Math.max((K.len+.95)/(.49*a),cab.roofY*3.65+K.len*.13);
        pos.set(Math.sin(angle)*d,cab.roofY*.44+d*.22,-Math.cos(angle)*d);
        scene.lookAt(0,cab.roofY*.44,0);
      }
      scene.updateProjectionMatrix();
      scene.updateMatrixWorld();
      matrix.multiplyMatrices(scene.projectionMatrix,scene.matrixWorldInverse);
    }

    function draw() {
      pending = 0;
      if (disposed || !model || !canvas.clientWidth || !canvas.clientHeight) return;
      const scale = Math.min(2,devicePixelRatio,1200/canvas.clientWidth,800/canvas.clientHeight);
      const w = Math.round(canvas.clientWidth*scale), h = Math.round(canvas.clientHeight*scale);
      if (!depth || canvas.width!==w || canvas.height!==h) {
        canvas.width=w; canvas.height=h;
        const target = format=>device.createTexture({size:[w,h],sampleCount:4,format,usage:GPUTextureUsage.RENDER_ATTACHMENT});
        msaa?.destroy(); depth?.destroy();
        msaa=target(format); depth=target('depth24plus');
      }
      camera();
      const finish = model.userData.carState.body.carFinish;
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments:[{view:msaa.createView(),resolveTarget:context.getCurrentTexture().createView(),
          clearValue:clear,loadOp:'clear',storeOp:'discard'}],
        depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'},
      });
      pass.setPipeline(pipeline);
      for (const {mesh,group,mode,buffer,values,inside} of parts) {
        if (view==='cockpit' ? !inside && mode!==0 : inside || (view==='seat' && mode===4)) continue;
        const geo = mesh.rimGeometry ?? mesh.geometry;
        if (!geo.attributes.position.count || geo.index?.count===0) continue;
        const entry = geometryBuffers(device,cache.get(geo),geo);
        matrix.toArray(values);
        mesh.matrixWorld.toArray(values,16);
        scene.position.toArray(values,32);
        const color = mode===0 ? finish?.paint : mesh.finishSource?.carFinish?.seat;
        (color ?? mesh.material?.color)?.toArray(values,36);
        values.set([mode,finish?.code ?? 0,openings,Number(!!color && mode===2 && !!geo.attributes.color)],40);
        device.queue.writeBuffer(buffer,0,values);
        pass.setBindGroup(0,group);
        pass.setVertexBuffer(0,entry.vertices);
        if (geo.index) {
          pass.setIndexBuffer(entry.indices,entry.format);
          pass.drawIndexed(geo.index.count);
        } else pass.draw(geo.attributes.position.count);
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
      canvas.dataset.api='webgpu';
    }
    function request() {
      if (!disposed && !pending) pending=requestAnimationFrame(()=>{
        try { draw(); } catch (error) { fail(error); }
      });
    }
    function setView(next) {
      view = next;
      angle = next==='side' ? -Math.PI/2 : next==='rear' ? Math.PI+.64 : -.84;
      viewChanged?.(view);
      request();
    }
    function rotate(dx) {
      if (view==='seat' || view==='plate' || view==='cockpit') setView('body');
      angle+=dx;
      if (view!=='free') {
        view='free';
        viewChanged?.(view);
      }
      request();
    }
    canvas.onpointerdown = e=>{
      if (pointer!=null || e.button!==0) return;
      canvas.setPointerCapture(e.pointerId);
      pointer=e.pointerId;
      last=e.clientX;
    };
    canvas.onpointermove = e=>{
      if (pointer!==e.pointerId) return;
      rotate((e.clientX-last)*.013);
      last=e.clientX;
    };
    canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>{ pointer=null; };
    canvas.onkeydown = e=>{
      if (e.key!=='ArrowLeft' && e.key!=='ArrowRight') return;
      e.preventDefault();
      rotate(e.key==='ArrowLeft' ? -.32 : .32);
    };
    observer=new ResizeObserver(request);
    observer.observe(canvas);
    return {
      set(car,next) {
        if (disposed) return;
        try {
          if (car!==selected) { build(car); selected=car; }
          release=applyAppearance(model,car,next);
          if (lastPlate!==next.plate) {
            const st=model.userData.carState;
            const ctx=sheet.getContext('2d');
            ctx.clearRect(0,0,512,384);
            ctx.drawImage((st.body.carFinish?.decal ?? st.decal).image,0,0,512,384);
            device.queue.copyExternalImageToTexture({source:sheet},{texture:atlas},[512,384]);
            lastPlate=next.plate;
          }
          request();
        } catch (error) { fail(error); }
      },
      setView, rotate, dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
