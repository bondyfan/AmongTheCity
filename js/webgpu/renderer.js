import { WORLD_SAMPLES } from './world-samples.js';
import { MobileViewCache } from './mobile-view-cache.js';
import { MobileDrive } from './mobile-drive.js';
import { sceneBuffers } from './scene-buffers.js';
import { MobileSurfaces } from './mobile-surfaces.js';
import { prepareDesktopSurfaces } from './desktop-surfaces.js';
import { GARMENT } from './garments.js';
import { drawAirfield } from './airfield.js';
import { drawClouds, warmClouds } from './cloud-volumes.js';
import { TyreVolume } from './tyre-volume.js';
import { flightPipeline } from './flight-surfaces.js';
import { cameraDepth } from './view-depth.js';
import { VENUE } from './venue-data.js';
import { WindowPass } from './window-pass.js';
import { visibleRanges } from './visible-ranges.js';
import { IndirectLight } from './indirect.js';
import { CrownAtlas } from './crowns.js';
import { Canopy } from './canopy.js';
import { AdditiveBlending, BackSide, DoubleSide } from 'three';
import { carBodyData } from '../carbody-data.js';
import { shader } from './shaders.js';
import { wakeMap } from './inland-wake.js';
import { Post, HDR } from './post.js';
import { ResourceCache, upload, vertexLayout } from './geometry.js';
import { SceneDraws, STRIDE } from './scene.js';
import { Textures } from './textures.js';
import { fillFrame, frameSize, roofOffset } from './lighting.js';
import { roofAtlas } from '../roofatlas.js';
import { cityPoints, pointLayout } from './distant-lights.js';
import { LampGrid } from './lamp-grid.js';
import { drawPanorama } from './panorama.js';
import { CropAtlas } from './crops/atlas.js';
import { Stands } from './crops/stands.js';
import { RAIN_POOL } from './wet-road.js';
import { interiorFinish } from '../interior-finishes.js';

export async function openRenderer(fail, surface, onProgress) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference:'high-performance' });
  if (!adapter) throw new DOMException('No WebGPU adapter','NotSupportedError');
  const device = await adapter.requestDevice();
  try {
    let error;
    const lost = reason => {
      error = reason;
      fail(reason);
    };
    device.lost.then(info => {
      if (info.reason !== 'destroyed') lost(info);
    });
    device.addEventListener('uncapturederror',event => lost(event.error));
    const canvas = surface ?? document.createElement('canvas');
    const context = canvas.getContext('webgpu');
    if (!context) throw new DOMException('Missing WebGPU canvas','NotSupportedError');
    if (!surface) {
      canvas.id = 'atc-webgpu';
      canvas.style.pointerEvents = 'none';
      canvas.setAttribute('aria-hidden','true');
    }
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({device,format,alphaMode:'opaque'});
    device.pushErrorScope('validation');
    const renderer = new WorldRenderer(device,canvas,context,format,onProgress);
    await renderer.ready;
    const validation = await device.popErrorScope();
    if (validation || error) throw validation || error;
    // Prepare the shared lobby canvases before driving up to the first
    // panel house. Keep secondary renderers and GPU uploads lazy.
    if (!surface) for (const kind of ['buttonLens','brushed','veneer','enamel','diffuser']) interiorFinish(kind);
    const info = adapter.info;
    renderer.label = info?.description || [info?.vendor, info?.architecture].filter(Boolean).join(' ') || 'GPU nezjištěna';
    return renderer;
  } catch (error) {
    device.destroy();
    throw error;
  }
}

const alpha = {srcFactor:'one',dstFactor:'one-minus-src-alpha'};
const blend = { color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha };
const add = { color:{srcFactor:'src-alpha',dstFactor:'one'},alpha };
const imprint = { color:{srcFactor:'dst',dstFactor:'one-minus-src-alpha'},alpha };
// In HDR a wet surface stores negative reflectivity in alpha. A shallow
// pool transmits the road colour and its existing reflection in tandem.
const shore = {color:blend.color,alpha:{...alpha,operation:'reverse-subtract'}};
const binding = (binding,buffer,visibility=GPUShaderStage.VERTEX) => ({binding,visibility,buffer:{type:buffer}});
const fragment = (binding,desc) => ({binding,visibility:GPUShaderStage.FRAGMENT,...desc});
const depthAttachment = (tex,depthClearValue=1,level=0) => ({
  view:tex.createView({baseMipLevel:level,mipLevelCount:1}), depthClearValue,depthLoadOp:'clear',depthStoreOp:'store',
});

export class WorldRenderer {
  cache = new ResourceCache();
  draws = new SceneDraws();
  crowns = new CrownAtlas();
  frame = new Float32Array(frameSize);
  pipelines = new Map();
  pending = [];
  ranges = [];

  constructor(device,canvas,context,format,onProgress) {
    this.device = device;
    this.canvas = canvas;
    this.context = context;
    // A long run of synchronous pipeline requests also blocks the GPU
    // process that composites the loading artwork. Queue descriptors until
    // construction succeeds and keep the number outstanding small.
    const jobs = [];
    const prepare = (target, key, desc) => {
      jobs.push(() => {
        const ready = desc.compute ? device.createComputePipelineAsync(desc) : device.createRenderPipelineAsync(desc);
        return ready.then(p => { target[key] = p; });
      });
    };
    this.canopy = new Canopy(device);
    this.post = new Post(device,format,prepare);
    this.lampGrid = new LampGrid(device);
    this.crops = new CropAtlas(device);
    this.stands = new Stands();
    this.module = device.createShaderModule({label:'Among The City',code:shader});
    this.dataLayout = device.createBindGroupLayout({entries:[
      binding(0,'uniform',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
      binding(1,'read-only-storage',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
      binding(2,'read-only-storage',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
      binding(3,'read-only-storage',GPUShaderStage.FRAGMENT),
      binding(4,'read-only-storage',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
      binding(5,'read-only-storage',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
    ]});
    this.lightLayout = device.createBindGroupLayout({entries:[
      fragment(0,{texture:{sampleType:'depth'}}),fragment(1,{sampler:{type:'comparison'}}),
      fragment(23,{sampler:{type:'non-filtering'}}),
      fragment(2,{texture:{viewDimension:'2d-array'}}),fragment(3,{sampler:{}}),
      fragment(4,{texture:{viewDimension:'2d-array'}}),
      ...[5,6,7,8].map(i=>fragment(i,{texture:{}})),fragment(9,{sampler:{}}),
      ...[10,11,12,13].map(i=>fragment(i,{texture:{}})),
      fragment(16,{texture:{viewDimension:'2d-array'}}),
      binding(21,'uniform',GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT),
      binding(22,'read-only-storage',GPUShaderStage.FRAGMENT),
      fragment(14,{texture:{viewDimension:'2d-array'}}),fragment(15,{texture:{viewDimension:'3d'}}),
    ]});
    const mapLayout = device.createBindGroupLayout({entries:[
      fragment(0,{texture:{}}),
      {binding:1,sampler:{},visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT},
      {binding:2,texture:{},visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT},
    ]});
    this.indirect = new IndirectLight(device,this.module,this.dataLayout,mapLayout,prepare);
    this.textures = new Textures(device,mapLayout,this.frame);
    const roofs=roofAtlas();
    this.roofs=roofs.tex;
    this.frame.set(roofs.metres,roofOffset);
    this.frame.set(roofs.avg,roofOffset+16);
    const layouts = [this.dataLayout,this.lightLayout,mapLayout];
    this.layout = device.createPipelineLayout({bindGroupLayouts:layouts});
    if (WORLD_SAMPLES === 1) {
      this.mobile = new MobileSurfaces(device,layouts);
      this.mobileViews = new MobileViewCache();
      this.mobileDrive = new MobileDrive();
    }
    this.windowPass = new WindowPass(device,this.module,this.layout,prepare);
    this.tyres = new TyreVolume(this,prepare,HDR,blend);
    const basic = device.createPipelineLayout({bindGroupLayouts:[this.dataLayout]});
    const caster = {
      layout:basic,vertex:{module:this.module,entryPoint:'caster',buffers:[vertexLayout]},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less',depthBias:1,depthBiasSlopeScale:1.2},
    };
    prepare(this,'caster',caster);
    this.draws.airShadows.init(device,caster,prepare);
    prepare(this,'personCaster',{...caster,
      vertex:{...caster.vertex,entryPoint:'personCaster'}});
    prepare(this,'contact',{
      layout:basic,vertex:{module:this.module,entryPoint:'contactVertex',buffers:[vertexLayout]},
      fragment:{module:this.module,entryPoint:'contactFragment',targets:[{format:HDR,blend}]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
    });
    prepare(this,'streetCaster',{...caster,
      vertex:{...caster.vertex,entryPoint:'streetCaster'},
      fragment:{module:this.module,entryPoint:'streetShadow',targets:[]},
    });
    this.foliage = device.createBindGroupLayout({entries:[fragment(3,{sampler:{}}),fragment(11,{texture:{}})]});
    prepare(this,'cutout',{...caster,
      layout:device.createPipelineLayout({bindGroupLayouts:[this.dataLayout,this.foliage]}),
      vertex:{...caster.vertex,entryPoint:'leafCaster'},
      fragment:{module:this.module,entryPoint:'leafMask',targets:[]},
    });
    prepare(this,'dome',{
      layout:device.createPipelineLayout({bindGroupLayouts:[this.dataLayout,this.lightLayout]}),
      vertex:{module:this.module,entryPoint:'skyVertex'},
      fragment:{module:this.module,entryPoint:'skyFragment',targets:[{format:HDR}]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
    });
    prepare(this,'mist',{
      layout:basic,vertex:{module:this.module,entryPoint:'mist'},
      fragment:{module:this.module,entryPoint:'sparkle',targets:[{
        format:HDR,blend:add,writeMask:GPUColorWrite.RED|GPUColorWrite.GREEN|GPUColorWrite.BLUE,
      }]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
    });
    prepare(this,'city',{
      layout:basic,vertex:{module:this.module,entryPoint:'cityPoint',buffers:[pointLayout]},
      fragment:{module:this.module,entryPoint:'cityGlow',targets:[{
        format:HDR,blend:add,writeMask:GPUColorWrite.RED|GPUColorWrite.GREEN|GPUColorWrite.BLUE,
      }]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
    });
    prepare(this,'grass',{
      layout:this.layout, vertex:{module:this.module,entryPoint:'vertex',buffers:[vertexLayout]},
      fragment:{module:this.module,entryPoint:'blade',targets:[{format:HDR}]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:true,depthCompare:'greater-equal'},
    });
    // The first city frame needs both single and double sided materials.
    // Warm their general pipelines before the first texture uploads.
    const surface = (cull, write, mode, cut = false) => {
      jobs.push(() => this.pipeline(cull,write,true,mode,cut,false,-1,false,true));
    };
    for (const cull of ['back','none']) {
      surface(cull,true,0);
      surface(cull,false,1);
    }
    surface('back',false,0);
    surface('none',true,0,true);
    this.mobile?.prepare(this,jobs,GARMENT,VENUE);
    if (!this.mobile) prepareDesktopSurfaces(this,jobs,GARMENT,VENUE);
    this.ready = (async () => {
      for (let i = 0; i < jobs.length; i += 3) {
        await Promise.all(jobs.slice(i,i+3).map(start => start()));
        onProgress?.(Math.min(i+3,jobs.length),jobs.length);
      }
    })();
  }

  pipeline(cullMode,write,test,blendMode,alphaTest=false,coverage=false,kind=-1,tree=false,prepare=false) {
    // Trees and clothed characters also have one surface per draw when
    // alpha testing is enabled. Keep the same cutouts in both pipelines.
    // On mobile shade() reads the original material from the instance.
    // Keep the separate garment vertex path for street clothing panels.
    const surfaceKind=this.mobile ? (kind===GARMENT ? kind : -1)
      : tree || kind===GARMENT ? kind : write && test && !blendMode && !alphaTest && !coverage &&
        (kind===0 || kind===1 || kind===2 || kind===3 || kind===14 || kind===15) ? kind : -1;
    const venue=kind===VENUE;
    if (this.mobile && tree) coverage=false; // TreePixel already supplies the full mask.
    const key = cullMode+(write?1:0)+(test?1:0)+blendMode+(alphaTest?1:0)+(coverage?1:0)+':'+(tree?'tree'+surfaceKind:venue?'venue':surfaceKind);
    if (this.pipelines.has(key)) return this.pipelines.get(key);
    const mobile = !venue && this.mobile;
    const desc = {
      layout:mobile ? mobile.layout : this.layout, vertex:{module:this.module,entryPoint:surfaceKind===GARMENT?'garmentVertex':'vertex',buffers:[vertexLayout]},
      fragment:{module:this.module,entryPoint:tree || mobile?'treeFragment':venue?'venueFragment':'fragment',
        constants:venue?{}:mobile?{surfaceKind}:{alphaTest:alphaTest?1:0,blended:blendMode!==0?1:0,surfaceKind},targets:[{
        format:HDR,blend:blendMode === 1 ? blend : blendMode === 2 ? add : blendMode === 3 ? imprint : blendMode === 4 ? shore : undefined,
      }]},
      primitive:{cullMode},multisample:{count:WORLD_SAMPLES,alphaToCoverageEnabled:coverage && WORLD_SAMPLES>1},
      depthStencil:{format:cameraDepth,depthWriteEnabled:write,depthCompare:test?'greater-equal':'always'},
    };
    const register = pipeline => {
      if (mobile) mobile.register(pipeline,alphaTest,blendMode,coverage,tree);
      this.pipelines.set(key,pipeline);
      return pipeline;
    };
    if (prepare) return this.device.createRenderPipelineAsync(desc).then(register);
    if(!mobile && surfaceKind>=0) {
      // The fallback must keep treeFragment and its complementary MSAA masks.
      const general=this.pipeline(cullMode,write,test,blendMode,alphaTest,coverage,-1,tree);
      this.pipelines.set(key,general);
      this.device.createRenderPipelineAsync(desc).then(register,()=>{});
      return general;
    }
    return register(this.device.createRenderPipeline(desc));
  }

  resize({renderer,settings}) {
    const { width, height } = renderer.domElement;
    if (!width || !height || Math.max(width,height) > this.device.limits.maxTextureDimension2D)
      throw new RangeError('WebGPU canvas size');
    if (!this.depth || this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.color?.destroy();
      this.depth?.destroy();
      const attachment = {size:[width,height],sampleCount:WORLD_SAMPLES,usage:GPUTextureUsage.RENDER_ATTACHMENT};
      if (WORLD_SAMPLES>1) this.color = this.device.createTexture({...attachment,format:HDR});
      this.depth = this.device.createTexture({...attachment,format:cameraDepth,
        usage:attachment.usage | GPUTextureUsage.TEXTURE_BINDING});
      this.post.resize(width,height,this.depth);
    }
    const size = settings.shadows ? settings.shadowRes : 1;
    if (this.shadow?.width !== size) {
      this.shadow?.destroy();
      this.draws.shadowValid = false;
      this.shadow = this.device.createTexture({size:[size,size],format:'depth24plus',
        mipLevelCount:size>1 ? 2 : 1,
        usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
    }
  }

  updateBuffers() {
    const {device,draws} = this;
    const frame = upload(device,this.uniforms,this.frame,GPUBufferUsage.UNIFORM);
    const instances = upload(device,this.instances,draws.instances.subarray(0,Math.max(1,draws.count)*STRIDE),GPUBufferUsage.STORAGE);
    const bones = upload(device,this.bones,draws.bones.subarray(0,Math.max(16,draws.boneCount)),GPUBufferUsage.STORAGE);
    if (this.uniforms !== frame || this.instances !== instances || this.bones !== bones) {
      this.uniforms = frame;
      this.instances = instances;
      this.bones = bones;
      this.group = this.dataGroup(instances,bones);
    }
  }

  dataGroup(instances,bones) {
    return this.device.createBindGroup({layout:this.dataLayout,entries:
      [this.uniforms,instances,bones,this.lampGrid.buffer,this.crops.buffer,this.draws.airShadows.buffer]
        .map((buffer,binding)=>({binding,resource:{buffer}}))});
  }

  batch(pass, draws, shadow=false, indirect=false, mirror=null, air=null) {
    const copies=indirect ? 3 : 1;
    const frustum=indirect ? this.draws.grid.captureBounds : mirror?.frustum ?? air?.frustum ?? this.draws.cameraView;
    const ranges=this.ranges;
    let prev, texture, bound;
    for (const draw of draws) {
      if (draw.tyreSmoke) {
        this.tyres.batch=draw;
        continue;
      }
      if (draw.volume) {
        drawClouds(pass,this,draw,HDR);
        prev=texture=bound=null;
        continue;
      }
      const {material:m,start,count,first,retained,leaves,boughs,facade}=draw;
      const picture=draw.crown && !shadow && !indirect && !mirror && this.crowns.group;
      const buffers=picture ? this.crowns.buffers : draw.buffers;
      const size=picture ? this.crowns.mesh.index.count : draw.size;
      if (!count) continue;
      // Indirect light also comes from behind the camera. Only trim fixed
      // world meshes against the padded voxel volume. Keep animated instances.
      const blocks=(!shadow || air) && draw.blocks && (!indirect || (!draw.blocks.instances &&
        (draw.kind===3 || draw.kind===11))) ? draw.blocks : null;
      const length=blocks ? visibleRanges(blocks,frustum,mirror,ranges) : 0;
      if (blocks && !length) continue;
      // Static instances are never skinned. Binding their own buffer for
      // the unused bones slot avoids rebuilds when the live pose table grows.
      if (retained && retained.bound !== retained.vertices) {
        retained.bound = retained.vertices;
        retained.group = this.dataGroup(retained.vertices,retained.vertices);
      }
      const data = retained ? retained.group : this.group;
      if (data !== bound) pass.setBindGroup(0,bound = data);
      if (indirect || mirror) {
        // Per-instance UVs already select the tile. Match the main pass so
        // turning the camera never uploads a whole crowd atlas per guest.
        const group=this.textures.map(this.cache,m.map?.sharedAtlas ?? m.map);
        if (group !== texture) pass.setBindGroup(2,texture = group);
      } else if (air) {
        if (prev!==air.pipeline) pass.setPipeline(prev=air.pipeline);
      } else if (shadow) {
        const pipeline=draws===this.draws.peopleCasters ? this.personCaster :
          leaves!=null ? this.cutout : draw.kind===3 ? this.streetCaster : this.caster;
        if (pipeline !== prev) pass.setPipeline(prev = pipeline);
        if (leaves!=null) pass.setBindGroup(1,this.textures.cuts);
      } else if (draw.kind===5 || draw.kind===6) {
        if (prev!==this.contact) pass.setPipeline(prev=this.contact);
      } else {
        // A visible cabin also needs the inside faces of the opposite pillars.
        const cabin = draw.kind===2 && this.draws.instances[first*STRIDE+28]===-3;
        const cull = boughs || cabin || m.side === DoubleSide ? 'none' : m.side === BackSide ? 'front' : 'back';
        const flight=m.userData.flightSurface;
        const pipeline = flight ? flightPipeline(this,flight,HDR) : m.userData.grassFade ? this.grass : this.pipeline(cull,m.depthWrite,m.depthTest,
          draw.kind === RAIN_POOL ? 4 : draw.kind === 24 ? 3 : m.blending === AdditiveBlending ? 2 : m.transparent ? 1 : 0,
          m.alphaTest > 0 || leaves != null || m.userData.glassU?.uDoorC?.value.z > .5,
          !!(m.alphaToCoverage && m.emissiveMap),draw.kind,leaves!=null);
        if (pipeline !== prev) {
          pass.setPipeline(prev = pipeline);
          const flags = this.mobile?.modes.get(pipeline);
          if (flags) pass.setBindGroup(3,flags);
        }
        const map=draw.poster ?? m.map ?? m.uniforms?.map?.value ?? m.uniforms?.uWaves?.value ?? carBodyData.get(m)?.decal;
        const layer = facade ? this.roofs : m.userData.linden ? m.normalMap :
            draw.layer ?? m.userData.wetlandMap ?? wakeMap(m) ?? m.emissiveMap;
        const atlas=m.userData.glassU && this.draws.seats.texture;
        const road = m.userData.roadMaps;
        const relief=m.userData.islandRelief;
        const group = picture || (draw.kind===16 && this.glassView) || (flight==='ocean' ? this.textures.surface(this.cache,map,m.uniforms.uMap.value) :
          flight==='runway' ? this.textures.map(this.cache,m.uniforms.aggregate.value) :
          relief?.band.value.z>0 ? this.textures.surface(this.cache,relief.detail.value,relief.cover.value) :
          road ? this.textures.surface(this.cache,
          (road.grit ?? road.granite).value,(road.repairs ?? road.facets).value) :
          atlas ? this.textures.seated(this.cache,map,atlas) : this.textures.surface(this.cache,map,layer));
        if (group !== texture) pass.setBindGroup(2,texture = group);
      }
      pass.setVertexBuffer(0,buffers.vertices);
      if (buffers.index) pass.setIndexBuffer(buffers.indices,buffers.format);
      if (blocks) {
        for(let i=0;i<length;i+=2) {
          const at=ranges[i], span=ranges[i+1]-at;
          const n=blocks.instances ? span : count, s=blocks.instances ? size : span;
          const from=blocks.instances ? start : at, base=blocks.instances ? first+at : first;
          if (buffers.index) pass.drawIndexed(s,n*copies,from,0,base*copies);
          else pass.draw(s,n*copies,from,base*copies);
        }
      } else if (buffers.index) pass.drawIndexed(size,count*copies,start,0,first*copies);
      else pass.draw(size,count*copies,start,first*copies);
    }
  }

  stagePhoto(map) {
    return this.textures.stagePhoto(this.cache,map);
  }

  renderShadows(encoder) {
    const {draws,shadow} = this;
    const vehicle = draws.vehicleShadow;
    const size = [shadow.width,shadow.height];
    if (draws.peopleCasters.length) {
      const people = encoder.beginRenderPass({colorAttachments:[],
        depthStencilAttachment:depthAttachment(shadow,1,1)});
      this.batch(people,draws.peopleCasters,true);
      people.end();
    }
    if (this.streetDepth && (!vehicle.root || this.streetDepth.width !== shadow.width)) {
      this.streetDepth.destroy();
      this.streetDepth = null;
    }
    if (vehicle.root && !this.streetDepth) {
      this.streetDepth = this.device.createTexture({size,format:shadow.format,
        usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    }
    if (draws.refreshShadow) {
      const pass = encoder.beginRenderPass({colorAttachments:[],
        depthStencilAttachment:depthAttachment(this.streetDepth ?? shadow)});
      this.batch(pass,draws.casters,true);
      pass.end();
      draws.shadowValid = true;
    }
    if (!vehicle.root) return;
    // Restore the street even if the car has just gone out of view. The
    // camera-relative light projection still belongs to the cached map.
    encoder.copyTextureToTexture({texture:this.streetDepth},{texture:shadow},size);
    if (!vehicle.casters.length) return;
    const pass = encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
      view:shadow.createView({mipLevelCount:1}),depthLoadOp:'load',depthStoreOp:'store'}});
    this.batch(pass,vehicle.casters,true);
    pass.end();
  }

  // Resolve the view behind the drops once, before drawing the pane. Reuse
  // its unused emission binding. Mobile, dry glass and exterior cameras keep
  // the single pass and the 1x1 neutral texture.
  prepareGlass(draws) {
    const active=this.color && draws.afterRain.some(({kind,material})=>
      kind===16 && !material.uniforms.low.value && material.uniforms.amount.value>.01);
    const {width,height}=this.canvas;
    if (this.wetGlass && (!active || this.wetGlass.width!==width || this.wetGlass.height!==height)) {
      this.wetGlass.destroy();
      this.wetGlass=this.glassView=this.glassResolve=null;
    }
    if (active && !this.wetGlass) {
      this.wetGlass=this.device.createTexture({label:'View through wet glass',size:[width,height],format:HDR,
        usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
      this.glassResolve=this.wetGlass.createView();
      this.glassView=this.textures.group(this.textures.white,false,this.wetGlass);
    }
  }

  // Use the incoming camera's real visibility pass once, while still covered.
  // Nothing here acquires a swap chain texture or signals a presented frame.
  stageOpening(frame, video = false) {
    if (this.openingUploads || (!video && this.openingStaged)) return false;
    const {draws,cache,device} = this;
    const meshes = new Set(), maps = new Set();
    draws.openingGeometry = meshes;
    try {
      draws.prepare(frame,cache,device);
    } finally {
      draws.openingGeometry = null;
    }
    for (const list of [draws.opaque,draws.blended,draws.afterRain]) {
      for (const draw of list) {
        const map = draw.poster ?? draw.material?.map;
        // UV windows of one atlas share the upload in Textures.surface.
        if (map?.isTexture && !map.isVideoTexture) maps.add(map.sharedAtlas ?? map);
      }
    }
    // Copy large images while the station's vertex buffers are still
    // unallocated. Reading a deferred sign's image would paint it early.
    const images = [...maps];
    if (!video) {
      const pixels = new Map();
      for (const map of images) {
        const image = map.source && Object.getOwnPropertyDescriptor(map.source,'data')?.value;
        pixels.set(map, image?.width * image?.height || 0);
      }
      images.sort((a,b) => pixels.get(b) - pixels.get(a));
    }
    const sources = video ? [...meshes,...images] : [...images,...meshes];
    if (video && this.mobileViews) {
      // No new world frame has advanced the cache under the video.
      // Release the outgoing view before uploading its replacement,
      // retaining shared meshes, atlas images and the lighting bindings.
      const {stone,relief,grain,field,leaves,mask,windows,sky} = this.textures;
      const keep = new Set([stone,relief,grain,field,leaves,mask,windows,sky,...sources]);
      keep.delete(undefined);
      this.mobileViews.retire(cache,cache.frame+1,keep);
    }
    this.openingStaged = true;
    this.openingUploads = {sources:sources.values(),video};
    return true;
  }

  pumpOpening() {
    const {openingUploads:batch,cache,device} = this;
    if (batch.error) throw batch.error;
    if (batch.waiting) return;
    const until = performance.now() + 8;
    let bytes = 0, count = 0;
    do {
      const {value:source,done} = batch.sources.next();
      if (done) {
        if (!count) { this.openingUploads = null; return; }
        break;
      }
      if (source.isTexture) {
        this.textures.map(cache,source);
        const texture = cache.items.get(source)?.texture;
        if (texture) bytes += texture.width * texture.height * 4;
      } else {
        const entry = cache.items.get(source);
        if (entry && !entry.vertices) {
          sceneBuffers(device,entry,source);
          bytes += entry.vertices.size + (entry.indices?.size ?? 0);
        }
      }
      count++;
    } while (bytes < 4*1024*1024 && count < 96 && performance.now() < until);
    // Only the subsequent full render belongs in the presentation queue.
    batch.waiting = true;
    device.queue.onSubmittedWorkDone().then(() => { batch.waiting = false; },
      error => { batch.error = error || new Error('WebGPU opening upload'); });
  }

  render(frame) {
    const {draws,device} = this;
    if (frame.player?.boarding && !frame.opening && !this.cloudPrograms) warmClouds(this,HDR);
    this.resize(frame);
    this.cache.advance();
    this.mobileViews?.advance(this.cache,frame);
    this.mobileDrive?.advance(this,frame);
    this.crowns.update(frame.climate?.bare ? null : frame.crownAtlas,this.textures,this.cache);
    draws.seats.update(frame.renderer,this.textures);
    draws.prepare(frame,this.cache,device);
    fillFrame(this.frame,draws,frame,this.canvas);
    this.lampGrid.update(device,frame.lightPools);
    this.stands.update(this,frame,this.crops,HDR);
    this.textures.grove.update(frame.world,frame.camera.position,frame.settings,this.textures);
    if (frame.world?.mats?.ortho && frame.camera.position.y-(frame.sky._shadowGround ?? frame.camera.position.y)<140)
      this.textures.pasture.update(frame.world.city,frame.camera.position,this.textures);
    this.lights = this.textures.lighting(this.lightLayout,this.foliage,this.shadow,this.cache,this.frame,this.canopy,this.indirect,this.windowPass);
    this.updateBuffers();
    const encoder = device.createCommandEncoder();
    this.canopy.render(encoder,frame.canopy);
    this.renderShadows(encoder);
    draws.airShadows.render(encoder,this);
    this.indirect.render(encoder,this);
    this.windowPass.render(encoder,this);
    this.prepareGlass(draws);
    const color={
      view:this.color ? this.color.createView() : this.post.sceneView,
      resolveTarget:this.color ? this.post.sceneView : undefined,
      clearValue:[0,0,0,1],loadOp:'clear',storeOp:this.color ? 'discard' : 'store',
    };
    const depth=depthAttachment(this.depth,0);
    let pass = encoder.beginRenderPass({
      colorAttachments:[this.wetGlass ? {...color,resolveTarget:this.glassResolve,storeOp:'store'} : color],
      depthStencilAttachment:depth,
    });
    pass.setBindGroup(0,this.group);
    pass.setBindGroup(1,this.lights);
    this.batch(pass,draws.opaque);
    this.stands.draw(pass,this);
    if (draws.airfield) drawAirfield(pass,this,HDR);
    if (draws.panorama) drawPanorama(pass,this,draws.panorama,HDR,cameraDepth);
    pass.setPipeline(this.dome);
    pass.draw(3);
    if (draws.cityLights.length || draws.lenses.count) {
      pass.setPipeline(this.city);
      pass.setBindGroup(0,this.group);
      draws.cityLights.forEach((source,tier)=>{
        const batch=cityPoints(this.cache,device,source,tier);
        if (!batch) return;
        pass.setVertexBuffer(0,batch.vertices);
        pass.draw(6,batch.count);
      });
      draws.lenses.draw(device,pass);
    }
    pass.setBindGroup(1,this.lights);
    this.batch(pass,draws.blended);
    const specks=this.frame[47]+this.frame[398];
    if (specks>0) {
      pass.setPipeline(this.mist);
      pass.setBindGroup(0,this.group);
      pass.draw(6,specks);
    }
    if (draws.afterRain.length) {
      if (this.wetGlass) {
        pass.end();
        // Keep the original depth and subpixel coverage of the hands, cowl and pillars.
        pass=encoder.beginRenderPass({colorAttachments:[{...color,loadOp:'load'}],
          depthStencilAttachment:{...depth,depthLoadOp:'load'}});
        pass.setBindGroup(0,this.group);
      }
      pass.setBindGroup(1,this.lights);
      this.batch(pass,draws.afterRain);
    }
    pass.end();
    this.tyres.render(encoder,this);
    this.post.render(encoder,this.context.getCurrentTexture().createView(),frame,this);
    device.queue.submit([encoder.finish()]);
    this.trackSubmission();
  }

  trackSubmission() {
    // Let Chrome flush the queue. Otherwise a fast CPU can fill the upload
    // buffer and block the main thread in writeBuffer for several frames.
    const done=this.device.queue.onSubmittedWorkDone();
    this.pending.push(done);
    const release=()=>{
      if (this.pending[0]===done) this.pending.shift();
      else {
        const index=this.pending.indexOf(done);
        if (index!==-1) this.pending.splice(index,1);
      }
    };
    done.then(release,release);
  }

  dispose() {
    this.canvas.remove();
    this.wetGlass?.destroy();
    this.cloudPass?.volume.destroy();
    this.crowns.dispose();
    this.crops.dispose();
    this.draws.seats.dispose();
    this.cache.dispose();
    this.textures.dispose();
    this.context.unconfigure();
    this.device.destroy();
  }
}
