// A single posed player, drawn only on a change, resize or drag. Use the
// city's skinned vertex layout without allocating its world, sky or shadows.
import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three';
import { geometryBuffers, upload, vertexLayout } from '../webgpu/geometry.js';
import { avatar } from './avatars.js';
import { makeHuman } from './human.js';
import { decodeLook, validLook } from './appearance.js';
import { portraitLight } from './portrait-light.js';
import { faceMaps, portraitGeometry } from './portrait-detail.js';
import { bindFace } from './face-geometry.js';
import { previewHead, previewOutfit } from './preview-outfit.js';
import { standardSize } from './measurements.js';

const rigid = new Float32Array(new Matrix4().elements);
const noGuides = new Float32Array(4);
function model(code, worn) {
  const look = decodeLook(validLook(code));
  const av = look && avatar(look.body);
  if (!av) throw Error('Postava není k dispozici.');
  const head = look.head === look.body ? null : avatar(look.head);
  const person = makeHuman(av, {height:av.height,indoors:true,cut:look.cut,worn},
    {near:true,seed:.37,calm:true,head});
  // Keep the standing pose for a consistent, front-facing portrait. Sampling
  // an idle clip here could freeze a glance over the shoulder in the gallery.
  person.state.kind = 'proc';
  if (av.meta?.hg) {
    const open = av.meta.build === 'full' ? .235 : .14;
    person.parts.armL.rotation.z = -open;
    person.parts.armR.rotation.z = open;
    person.parts.elbowL.rotation.x = person.parts.elbowR.rotation.x = .085;
  }
  try { person.pose(); } catch (e) { person.dispose(); throw e; }
  return person;
}

export async function freePortrait(canvas, signal, failed, picker=false) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (signal.aborted) return;
  if (!adapter) throw Error('WebGPU');
  const device = await adapter.requestDevice();
  if (signal.aborted) { device.destroy(); return; }
  const main = {canvas,context:canvas.getContext('webgpu'),rows:[]};
  // The head, clothes and gallery can all use the same atlas. Only the
  // pixels are shared. Each row still supplies its own UV transform.
  const images = new Map();
  function releaseImage(row) {
    if (!row.pixels) return;
    if (--row.pixels.users === 0) {
      images.delete(row.image);
      row.pixels.texture.destroy();
    }
    row.image = row.pixels = null;
  }
  let tile, person, frame, drag, rewindFrame, disposed = false, yaw = -.30, face = false;
  const camera = new PerspectiveCamera(28,1,.05,12);
  camera.coordinateSystem = WebGPUCoordinateSystem;
  const light = new OrthographicCamera(-1,1,1,-1,.1,4.1);
  light.coordinateSystem = WebGPUCoordinateSystem;
  const direction = new Vector3(-.69,.45,-.76).normalize();
  const transform = new Matrix4(), uniforms = new Float32Array(72);
  const resize = new ResizeObserver(schedule);
  function close() {
    if (disposed) return;
    disposed = true;
    resize.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(rewindFrame);
    person?.dispose();
    main.context?.unconfigure();
    tile?.context.unconfigure();
    images.clear();
    main.rows.length = 0;
    if (tile) tile.rows.length = 0;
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
  let pipeline, sampler, caster, depth, compare, faceMap;
  try {
    main.context.configure({device,format,alphaMode:'premultiplied'});
    const module = device.createShaderModule({code:portraitLight});
    caster = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'pose',buffers:[vertexLayout]},
      fragment:{module,entryPoint:'castDepth',targets:[]},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
    });
    if (disposed) return;
    depth = device.createTexture({size:[1024,1024],format:'depth24plus',
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
    compare = device.createSampler({magFilter:'linear',minFilter:'linear',compare:'less-equal'});
    faceMap = faceMaps(device,signal,schedule);
    pipeline = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'pose',buffers:[vertexLayout]},
      fragment:{module,entryPoint:'shade',targets:[{format}]},
      multisample:{count:4}, depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
    });
    if (disposed) return;
    sampler = device.createSampler({magFilter:'linear',minFilter:'linear'});
  } catch (e) { close(); throw e; }

  function prepare(mesh,row,av,surface,closeup,clothes,body=false) {
    const m = mesh.material;
    let g = body ? clothes : mesh.hgFace ? mesh.hgFace(mesh.geometry) : mesh.geometry;
    if (!body && mesh.hgCut) g = mesh.hgCut(g);
    if (!body && clothes) g = previewHead(g,av);
    if (av) {
      row.shaped = !!g.userData.shaped;
      row.proportioned = !!g.userData.proportioned;
    }
    const portrait = portraitGeometry(g);
    geometryBuffers(device,row,portrait);
    const guides = portrait.guides ?? noGuides;
    if (row.guides !== guides) {
      row.guides = guides;
      row.strands = upload(device,row.strands,guides,GPUBufferUsage.STORAGE);
    }
    row.locks = closeup && portrait.locks;
    const map = m.map, image = map?.image;
    if (!row.pixels || image !== row.image) {
      releaseImage(row);
      row.image = image;
      row.pixels = images.get(image);
      if (!row.pixels) {
        const size = [image?.width || 1, image?.height || 1];
        const texture = device.createTexture({size,format:'rgba8unorm-srgb',
          usage:GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT});
        if (image) device.queue.copyExternalImageToTexture({source:image},{texture},size);
        else device.queue.writeTexture({texture},new Uint8Array([255,255,255,255]),{},size);
        row.pixels = {texture, users:0};
        images.set(image,row.pixels);
      }
      row.pixels.users++;
    }
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    transform.toArray(uniforms);
    mesh.matrixWorld.toArray(uniforms,16);
    uniforms.set([map?.offset.x ?? 0,map?.offset.y ?? 0,map?.repeat.x ?? 1,map?.repeat.y ?? 1],32);
    m.color.toArray(uniforms,36);
    uniforms[39] = m.opacity;
    uniforms[40] = m.userData.frank ? 2 : av?.meta?.hg ? 1 : 0;
    uniforms[41] = surface.scale;
    uniforms[42] = g.userData.hgLevel === 0 ? 1 : 0;
    transform.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse).toArray(uniforms,44);
    camera.position.toArray(uniforms,60);
    direction.toArray(uniforms,64);
    uniforms[67] = light.right / 512;
    uniforms[68] = g.userData.ageDelta || 0;
    uniforms[69] = body ? (av.sex==='f' ? 2 : 1) : 0;
    uniforms[70] = body ? av.rig.dims.hipY : 0;
    let pose = mesh.skeleton?.boneMatrices ?? rigid;
    const garment = m.userData.garment;
    uniforms[43] = 0;
    if (!clothes && garment && (garment[4] || garment[5] || garment[6])) {
      uniforms[43] = -pose.length / 16;
      const data = new Float32Array(pose.length + garment.length);
      data.set(pose);
      data.set(garment,pose.length);
      pose = data;
    }
    uniforms[63] = -1;
    row.light = upload(device,row.light,uniforms,GPUBufferUsage.UNIFORM);
    uniforms[63] = 1;
    row.view = upload(device,row.view,uniforms,GPUBufferUsage.UNIFORM);
    row.pose = upload(device,row.pose,pose,GPUBufferUsage.STORAGE);
    const shared = [{binding:1,resource:{buffer:row.pose}}, {binding:7,resource:{buffer:row.strands}},
      {binding:2,resource:row.pixels.texture.createView()}, {binding:3,resource:sampler}];
    row.shadow = device.createBindGroup({layout:caster.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:row.light}}, ...shared,
    ]});
    row.lit = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:row.view}}, ...shared, {binding:4,resource:surface.texture.createView()},
      {binding:5,resource:depth.createView()}, {binding:6,resource:compare},
    ]});
    row.range = g.drawRange;
    row.size = g.attributes.position.count;
  }
  function part(pass,row,group) {
    pass.setBindGroup(0,group);
    pass.setVertexBuffer(0,row.vertices);
    const {start,count} = row.range;
    if (row.index) {
      pass.setIndexBuffer(row.indices,row.format);
      pass.drawIndexed(Math.min(count,row.index.count-start),1,start);
      if (group===row.lit && row.locks) {
        for (const lock of row.locks) pass.drawIndexed(lock.count,9,lock.start,0,1);
      }
    } else pass.draw(Math.min(count,row.size-start),1,start);
  }

  function draw(target, actor, framing, angle) {
    const torso=framing==='torso', closeup=framing===true;
    const {canvas,context,rows} = target;
    const w = target === main ? canvas.clientWidth : 144, h = target === main ? canvas.clientHeight : 176;
    if (disposed || !actor || !w || !h) return;
    const scale = target === main ? Math.min(Math.max(1.35,devicePixelRatio), 1280 / Math.max(w,h)) : 1;
    const size = [Math.round(w*scale), Math.round(h*scale)];
    if (!target.depth || canvas.width !== size[0] || canvas.height !== size[1]) {
      [canvas.width,canvas.height] = size;
      target.depth?.destroy();
      target.color?.destroy();
      const opts = {size,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT};
      target.depth = device.createTexture({...opts,format:'depth24plus'});
      target.color = device.createTexture({...opts,format});
    }
    const height = actor.avatar.height * actor.group.scale.y;
    const portrait = closeup && target===main && actor.avatar.meta?.hg;
    const frank = portrait && actor.preset==='frank';
    const crest = portrait && actor.cut==='crest';
    // Fit each figure to its tile. Keep a common scale on the main stage
    // so height changes remain visible and shoes clear the rotation hint.
    const tileFigure = target!==main && !closeup;
    const centre = tileFigure ? height*.5 : picker ? .94 : 1;
    const y = closeup ? height-(crest ? .08 : frank ? .095 : portrait ? .129 : .14) : torso ? height*.675 : centre;
    camera.aspect = w/h;
    camera.fov = crest ? 21 : portrait ? 17 : 28;
    const distance = frank ? 1.17 : portrait ? 1.27 : closeup ? .93 : torso ? height*1.53 : tileFigure ? height*2.28 : 4.55;
    camera.position.set(0,y+(frank ? -.11 : .04), -distance * Math.max(1,.54/camera.aspect));
    camera.lookAt(0,y,0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const width = closeup ? .39 : height*.76;
    light.left = light.bottom = -width;
    light.right = light.top = width;
    light.position.copy(direction).multiplyScalar(2);
    light.position.y += y;
    light.lookAt(0,y,0);
    light.updateMatrixWorld();
    light.updateProjectionMatrix();
    actor.group.rotation.y = angle+(actor.preset==='frank' && target===main ? .48 : 0);
    actor.group.updateMatrixWorld(true);
    // The static pose has no world camera to trigger HG's normal LOD hook.
    // Only the large preview requests the near mesh. A failed request keeps
    // the already posed street mesh, including on mobile.
    if (target === main && actor.avatar.nearGeometry) actor.parts.cluster.geometry = actor.avatar.nearGeometry;
    else if (actor.avatar.selectStreet) actor.parts.cluster.geometry = actor.avatar.selectStreet();
    const cluster = actor.parts.cluster;
    if (cluster.material.userData.garment && !cluster.material.userData.frank && cluster.material !== actor.avatar.material) {
      cluster.material.map = actor.avatar.material.map;
    }
    const surface = faceMap(portrait ? actor.avatar : null);
    const clothes=picker && actor.avatar.meta?.hg ? previewOutfit(actor) : null;
    let count = 0;
    actor.group.traverseVisible(mesh => {
      if (mesh.isSkinnedMesh || (mesh.isMesh && mesh.parent === actor.parts.headS)) {
        const av=mesh===cluster ? actor.avatar : null;
        prepare(mesh,rows[count++] ??= {},av,surface,portrait,av && clothes);
        if (av && clothes) prepare(mesh,rows[count++] ??= {},av,surface,false,clothes,true);
      }
    });
    for (let i=count;i<rows.length;i++) releaseImage(rows[i]);
    const encoder = device.createCommandEncoder();
    const shadow = encoder.beginRenderPass({colorAttachments:[],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
    shadow.setPipeline(caster);
    for (let i=0;i<count;i++) part(shadow,rows[i],rows[i].shadow);
    shadow.end();
    const pass = encoder.beginRenderPass({
      colorAttachments:[{view:target.color.createView(),resolveTarget:context.getCurrentTexture().createView(),
        clearValue:[0,0,0,0],loadOp:'clear',storeOp:'discard'}],
      depthStencilAttachment:{view:target.depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'},
    });
    pass.setPipeline(pipeline);
    for (let i=0;i<count;i++) part(pass,rows[i],rows[i].lit);
    pass.end();
    device.queue.submit([encoder.finish()]);
    canvas.dataset.api = 'webgpu';
    canvas.dataset.framing = closeup ? 'face' : torso ? 'torso' : 'body';
    canvas.dataset.body = actor.avatar.id;
    canvas.dataset.outfit = clothes ? actor.avatar.sex==='f' ? 'denim-shorts' : 'denim-jeans' : '';
    canvas.dataset.height = String(Math.round(height*100));
    canvas.dataset.preset = actor.preset ?? '';
    canvas.dataset.shaped = String(rows[0].shaped);
    canvas.dataset.proportioned = String(rows[0].proportioned);
    canvas.dataset.surface = String(surface.scale>0);
    canvas.dataset.detail = String(actor.parts.cluster.geometry.userData.hgLevel ?? '');
  }
  function schedule() {
    if (!disposed && !frame) frame = requestAnimationFrame(() => {
      frame = 0;
      try { draw(main,person,face,yaw); } catch { fail(); }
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
  let current, outfit, updateFace, returningTo;
  function show(code, closeup, worn) {
    if (disposed) return;
    try {
      const look = current !== code && decodeLook(code);
      if (look && updateFace && person.avatar.id === look.body && person.preset===look.preset && outfit === worn) {
        person.haircut(look.cut);
        if (returningTo) returningTo = look;
        else updateFace(look.face,look.proportions,look.size);
        current = code;
      } else if (current !== code || outfit !== worn) {
        cancelAnimationFrame(rewindFrame);
        returningTo = null;
        const next = model(code,worn);
        person?.dispose();
        person = next;
        current = code;
        outfit = worn;
        const av = person.avatar;
        const selected = decodeLook(code);
        updateFace = null;
        if (av.meta?.hg) {
          const apply = bindFace(next,selected.face,schedule,selected.preset,selected.proportions,selected.size);
          updateFace = (face,body,size) => {
            next.group.scale.setScalar(size ? size.cm/(100*av.height) : 1);
            next.preview={size,proportions:body};
            apply(face,body,size);
          };
          updateFace(selected.face,selected.proportions,selected.size);
        }
        if (picker && av.sex==='f') {
          const shorts=avatar('hg_kamila');
          shorts?.selectStreet?.();
          shorts?.streetWait?.then(schedule);
        }
        if (av.selectDetail) {
          av.selectDetail(0,person.parts.cluster.geometry);
          av.detailWait?.then(() => { if (next === person) schedule(); });
        }
        av.selectStreet?.();
        av.streetWait?.then(() => { if (next === person) schedule(); });
        for (const a of new Set([av,person.headAvatar])) a.hiWait?.then(schedule);
      }
      face = closeup;
      schedule();
    } catch { fail(); }
  }
  async function thumbnail(code, closeup) {
    if (disposed) return '';
    if (!tile) {
      const canvas = document.createElement('canvas'), context = canvas.getContext('webgpu');
      context.configure({device,format,alphaMode:'premultiplied'});
      tile = {canvas,context,rows:[]};
    }
    const actor = model(code);
    try {
      const look=decodeLook(code);
      if (look?.preset) {
        bindFace(actor,look.face,null,look.preset);
        await actor.faceWait;
        if (disposed || !actor.parts.cluster.material.userData.frank) return '';
      }
      draw(tile,actor,closeup,.08);
      if (look?.preset && tile.canvas.dataset.shaped!=='true') return '';
      return tile.canvas.toDataURL();
    } finally { actor.dispose(); }
  }
  // Only the portrait sees fractional morph weights. Storage, gameplay and
  // network packets always use the selected character's canonical code.
  function rewind(previous, duration) {
    const from = decodeLook(previous), to = current && decodeLook(current);
    if (disposed || !updateFace || !from || !to || from.body !== to.body || from.preset !== to.preset) return;
    cancelAnimationFrame(rewindFrame);
    const start = performance.now();
    returningTo = to;
    const baseSize = standardSize(person.avatar.meta);
    function blendSize(t) {
      if (!from.size && !returningTo.size) return;
      const start = from.size || baseSize, end = returningTo.size || baseSize;
      const mix = k => end[k] !== (to.size || baseSize)[k] ? end[k] : start[k]*(1-t)+end[k]*t;
      return {cm:mix('cm'),kg:mix('kg'),age:mix('age'),bust:mix('bust'),seat:mix('seat')};
    }
    // Let a new slider respond immediately while the previous one eases back.
    function blend(key,t) {
      const a = from[key], b = returningTo[key], base = to[key];
      return (a || b)?.map((_,i) => {
        const target = b?.[i] ?? 0;
        if (target !== (base?.[i] ?? 0)) return target;
        return (a?.[i] ?? 0)*(1-t) + target*t;
      });
    }
    function tick(now) {
      if (disposed) return;
      const u = Math.min(1,Math.max(0,(now-start)/duration));
      const t = u*u*(3-2*u);
      if (u < 1) {
        updateFace(blend('face',t),blend('proportions',t),blendSize(t));
        rewindFrame = requestAnimationFrame(tick);
      } else {
        updateFace(returningTo.face,returningTo.proportions,returningTo.size);
        returningTo = null;
      }
      schedule();
    }
    tick(start);
  }
  return {show,thumbnail,rewind};
}
