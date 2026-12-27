// A single posed player, drawn only on a change, resize or drag. Use the
// city's skinned vertex layout without allocating its world, sky or shadows.
import { Matrix4, PerspectiveCamera, WebGPUCoordinateSystem } from 'three';
import { geometryBuffers, upload, vertexLayout } from '../webgpu/geometry.js';
import { avatar } from './avatars.js';
import { makeHuman } from './human.js';
import { decodeLook } from './appearance.js';

const shader = `
struct View { mvp:mat4x4f, model:mat4x4f, tile:vec4f, tint:vec4f }
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> bones:array<mat4x4f>;
@group(0) @binding(2) var picture:texture_2d<f32>;
@group(0) @binding(3) var linearSampler:sampler;
struct Vertex {
  @builtin(position) clip:vec4f,
  @location(0) normal:vec3f,
  @location(1) uv:vec2f,
  @location(2) color:vec3f
}
@vertex fn pose(@location(0) p:vec4f, @location(1) n:vec4f, @location(2) color:vec4f,
  @location(3) uv:vec2f, @location(5) j:vec4u, @location(6) w:vec4f) -> Vertex {
  let skin = bones[j.x]*w.x + bones[j.y]*w.y + bones[j.z]*w.z + bones[j.w]*w.w;
  var out:Vertex;
  out.clip = view.mvp * skin * vec4f(p.xyz,1);
  out.normal = (view.model * skin * vec4f(n.xyz,0)).xyz;
  out.uv = view.tile.xy + uv * view.tile.zw;
  out.color = select(view.tint.rgb,color.rgb,color.a>0);
  return out;
}
@fragment fn shade(v:Vertex) -> @location(0) vec4f {
  let tex = textureSample(picture,linearSampler,v.uv);
  if (tex.a < .46) { discard; }
  let n = normalize(v.normal);
  let key = max(dot(n,normalize(vec3f(-.5,.7,-.85))),0.);
  let rim = pow(1.-abs(n.z),3.);
  let light = vec3f(.56,.61,.72) + vec3f(.92,.84,.73)*key;
  let base = select(v.color,tex.rgb,view.tint.a>0.);
  return vec4f(pow(base*light + rim*vec3f(.12,.08,.05),vec3f(.4545)),1.);
}`;

export async function freePortrait(canvas, signal, failed) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (signal.aborted) return;
  if (!adapter) throw Error('WebGPU');
  const device = await adapter.requestDevice();
  if (signal.aborted) { device.destroy(); return; }
  const context = canvas.getContext('webgpu');
  let person, depth, color, frame, drag, disposed = false, yaw = .18, face = false;
  const rows = [];
  const camera = new PerspectiveCamera(28,1,.05,12);
  camera.coordinateSystem = WebGPUCoordinateSystem;
  const transform = new Matrix4(), uniforms = new Float32Array(40);
  const resize = new ResizeObserver(schedule);
  function close() {
    if (disposed) return;
    disposed = true;
    resize.disconnect();
    cancelAnimationFrame(frame);
    person?.dispose();
    context?.unconfigure();
    device.destroy();
  }
  function fail() {
    if (disposed) return;
    close();
    failed();
  }
  signal.addEventListener('abort', close, {once:true});
  device.lost.then(fail);
  device.addEventListener('uncapturederror', fail);
  const format = navigator.gpu.getPreferredCanvasFormat();
  let pipeline, sampler;
  try {
    context.configure({device,format,alphaMode:'premultiplied'});
    const module = device.createShaderModule({code:shader});
    pipeline = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'pose',buffers:[vertexLayout]},
      fragment:{module,entryPoint:'shade',targets:[{format}]},
      multisample:{count:4}, depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
    });
    if (disposed) return;
    sampler = device.createSampler({magFilter:'linear',minFilter:'linear'});
  } catch (e) { close(); throw e; }

  function part(pass, mesh, row) {
    const { geometry:g, material:m } = mesh;
    geometryBuffers(device,row,g);
    const map = m.map, image = map?.image;
    if (!row.texture || image !== row.image) {
      row.texture?.destroy();
      row.image = image;
      const size = [image?.width || 1, image?.height || 1];
      row.texture = device.createTexture({size,format:'rgba8unorm-srgb',
        usage:GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT});
      if (image) device.queue.copyExternalImageToTexture({source:image},{texture:row.texture},size);
      else device.queue.writeTexture({texture:row.texture},new Uint8Array([255,255,255,255]),{},size);
    }
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    transform.toArray(uniforms);
    mesh.matrixWorld.toArray(uniforms,16);
    uniforms.set([map?.offset.x ?? 0,map?.offset.y ?? 0,map?.repeat.x ?? 1,map?.repeat.y ?? 1],32);
    m.color.toArray(uniforms,36);
    uniforms[39] = image ? 1 : 0;
    row.view = upload(device,row.view,uniforms,GPUBufferUsage.UNIFORM);
    row.pose = upload(device,row.pose,mesh.skeleton.boneMatrices,GPUBufferUsage.STORAGE);
    pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:row.view}}, {binding:1,resource:{buffer:row.pose}},
      {binding:2,resource:row.texture.createView()}, {binding:3,resource:sampler},
    ]}));
    pass.setVertexBuffer(0,row.vertices);
    const {start,count} = g.drawRange;
    if (row.index) {
      pass.setIndexBuffer(row.indices,row.format);
      pass.drawIndexed(Math.min(count,row.index.count-start),1,start);
    } else pass.draw(Math.min(count,g.attributes.position.count-start),1,start);
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (disposed || !person || !w || !h) return;
    const scale = Math.min(devicePixelRatio, 960 / Math.max(w,h));
    const size = [Math.round(w*scale), Math.round(h*scale)];
    if (!depth || canvas.width !== size[0] || canvas.height !== size[1]) {
      [canvas.width,canvas.height] = size;
      depth?.destroy();
      color?.destroy();
      const opts = {size,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT};
      depth = device.createTexture({...opts,format:'depth24plus'});
      color = device.createTexture({...opts,format});
    }
    const height = person.avatar.height;
    const y = face ? height-.19 : height*.52;
    camera.aspect = w/h;
    camera.position.set(0,y+.04, -(face ? 1.49 : height*2.52) * Math.max(1,.54/camera.aspect));
    camera.lookAt(0,y,0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    person.group.rotation.y = yaw;
    person.group.updateMatrixWorld(true);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments:[{view:color.createView(),resolveTarget:context.getCurrentTexture().createView(),
        clearValue:[0,0,0,0],loadOp:'clear',storeOp:'discard'}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'},
    });
    pass.setPipeline(pipeline);
    let i = 0;
    person.group.traverseVisible(mesh => {
      if (mesh.isSkinnedMesh) part(pass,mesh,rows[i++] ??= {});
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
    canvas.dataset.api = 'webgpu';
  }
  function schedule() {
    if (!disposed && !frame) frame = requestAnimationFrame(() => {
      frame = 0;
      try { draw(); } catch { fail(); }
    });
  }
  resize.observe(canvas);
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    drag = {x:e.clientX, yaw, id:e.pointerId};
  }, {signal});
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return;
    yaw = drag.yaw + (e.clientX - drag.x)*.012;
    schedule();
  }, {signal});
  canvas.addEventListener('lostpointercapture', () => { drag = null; }, {signal});
  let current;
  return (code, closeup) => {
    if (disposed) return;
    try {
      if (current !== code) {
        person?.dispose();
        const look = decodeLook(code), av = avatar(look.body);
        person = makeHuman(av, {height:av.height,indoors:true,cut:look.cut},
          {near:true,seed:.37,calm:true,head:avatar(look.head)});
        person.pose();
        current = code;
        for (const a of new Set([person.avatar,person.headAvatar])) a.hiWait?.then(schedule);
      }
      face = closeup;
      schedule();
    } catch { fail(); }
  };
}
