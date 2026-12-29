import { woodlandUniforms } from '../forest-litter.js';
import { GroveShade } from './grove-shade.js';
import { Pasture } from './pasture.js';
import { Mipmaps } from './mipmaps.js';
import { RedFormat, RGFormat, RepeatWrapping, SRGBColorSpace } from 'three';
import { surfaceTextures } from '../surfaces.js';
import { bankTexture } from '../weather-material.js';
import { uploadMeadowBed } from '../meadow-bed.js';
import { uploadRoots } from './grass-roots.js';
import { snowFields } from '../snow-fields.js';
import { scans, renderDetail } from '../miru-material.js';
import { townUniforms } from '../street-light.js';
import { litTexture } from '../facadeatlas.js';
import { sheetCanvas } from '../loading/mobile-sheet.js';

const entry = (binding,resource) => ({binding,resource});
const linear = { minFilter:'linear', magFilter:'linear', mipmapFilter:'linear' };
const repeat = { ...linear, addressModeU:'repeat', addressModeV:'repeat' };

export class Textures {
  constructor(device,layout,frame) {
    this.device = device;
    this.layout = layout;
    this.clamp = device.createSampler(linear);
    this.mips = new Mipmaps(device,this.clamp);
    this.wrap = device.createSampler(repeat);
    this.pcf = device.createSampler({ ...linear, compare:'less-equal' });
    this.blockers = device.createSampler();
    this.white = this.create(1,1);
    device.queue.writeTexture({texture:this.white},new Uint8Array([255,255,255,255]),{},[1,1]);
    this.plain = this.group(this.white,false);
    const { albedo, normal, scale } = surfaceTextures();
    frame.set(scale,64);
    // Keep the 16 sampled-texture limit. The final layer is the same
    // linear 256 px field used by snow-contact and the WebGL material.
    this.bedLayer = albedo.image.depth+1;
    this.terrain = this.layers(albedo.image,bankTexture().image,2);
    // Three linear fields share mip zero of the normal array.
    this.pasture = new Pasture();
    this.grove = new GroveShade();
    this.groveLayer = normal.image.depth + 1;
    this.lotsLayer = this.groveLayer + 1;
    this.normals = this.layers(normal.image, null, 3);
    this.groundSampler = device.createSampler({...repeat,maxAnisotropy:4});
  }
  layers({width,height,depth,data},extra,reserved=0) {
    const tex = this.create(width,height,false,depth+(extra ? 1 : 0)+reserved);
    this.device.queue.writeTexture({texture:tex},data,
      {bytesPerRow:width*4,rowsPerImage:height},[width,height,depth]);
    if (extra) this.device.queue.writeTexture({texture:tex,origin:[0,0,depth+reserved]},extra.data,
      {bytesPerRow:width*4},[width,height]);
    this.mips.generate(tex);
    return tex;
  }
  create(w,h,srgb=false,layers=1,mips=true,channels=4) {
    return this.device.createTexture({
      size:[w,h,layers],mipLevelCount:mips ? 1+Math.floor(Math.log2(Math.max(w,h))) : 1,
      format:channels===1 ? 'r8unorm' : channels===2 ? 'rg8unorm' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage:GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }
  // Road variants use both per-material slots for grit and repairs. Keep
  // the litter and its moving mask together in one shared texture binding.
  forest(litter,mask) {
    if (!litter || !mask) return this.white;
    const {width:w,height:h,data}=litter.image;
    const {width,height}=mask.image;
    if (this.litter!==litter || this.litterVersion!==litter.version) {
      this.wood?.destroy();
      this.wood=this.create(w,h,false,2);
      this.device.queue.writeTexture({texture:this.wood},data,{bytesPerRow:w*4},[w,h]);
      this.mips.generate(this.wood,1);
      this.litter=litter;
      this.litterVersion=litter.version;
      this.maskMap=null;
    }
    if (this.maskMap!==mask || this.maskVersion!==mask.version) {
      // Centre the metre grid at native resolution in the padded layer.
      // Expand R8 into the red byte only when the streaming window changes.
      if (this.maskPixels?.length!==width*height) this.maskPixels=new Uint32Array(width*height);
      this.maskPixels.set(mask.image.data);
      this.device.queue.writeTexture({texture:this.wood,origin:[(w-width)/2,(h-height)/2,1]},
        this.maskPixels,{bytesPerRow:width*4},[width,height]);
      this.maskMap=mask;
      this.maskVersion=mask.version;
    }
    return this.wood;
  }
  lighting(layout, foliage, shadow, cache, frame, canopy, indirect, windowsPass) {
    uploadMeadowBed(this);
    uploadRoots(this);
    // The 13 surface scales leave the final three floats of scales[3] free.
    const {centre, map} = snowFields;
    frame[77] = centre.x;
    frame[78] = centre.y;
    frame[79] = centre.z;
    if (centre.z>0 && map && (this.lots !== map || this.lotsVersion !== map.version)) {
      const {width,height,data} = map.image;
      this.device.queue.writeTexture({texture:this.normals,origin:[0,0,this.lotsLayer]},
        data,{bytesPerRow:width*4},[width,height]);
      this.lots = map;
      this.lotsVersion = map.version;
    }
    const fetch = map => this.map(cache,map) === this.plain ? this.white : cache.get(map).texture;
    const stone = fetch(scans.paving.value), relief = fetch(scans.normal.value);
    const grain = fetch(scans.rough.value), field = fetch(townUniforms.uTownField.value);
    frame[371] = stone !== this.white && relief !== this.white && grain !== this.white ? renderDetail.value : 0;
    const leaves=fetch(scans.leaves.value), mask=fetch(scans.alpha.value);
    const windows=fetch(litTexture());
    const sky=fetch(scans.sky.value);
    const woodland=this.forest(woodlandUniforms.uLitter.value,woodlandUniforms.uWoodMask.value);
    if (this.shadow !== shadow || this.stone !== stone || this.relief !== relief || this.grain !== grain ||
        this.field !== field || this.leaves !== leaves || this.mask !== mask || this.windows !== windows || this.sky !== sky || this.woodland !== woodland) {
      Object.assign(this,{shadow,stone,relief,grain,field,leaves,mask,windows,sky,woodland});
      this.lights = this.device.createBindGroup({layout, entries:[
        entry(0,shadow.createView()),entry(1,this.pcf),entry(2,this.terrain.createView()),entry(3,this.wrap),
        entry(4,this.normals.createView()),entry(5,stone.createView()),entry(6,relief.createView()),
        entry(7,grain.createView()),entry(8,field.createView()),entry(9,this.groundSampler),
        entry(10,leaves.createView()),entry(11,mask.createView()),entry(12,windows.createView()),
        entry(13,sky.createView()),entry(14,canopy.maps),entry(15,indirect.view),
        entry(16,woodland.createView({dimension:'2d-array'})),
        entry(21,{buffer:windowsPass.uniform}),entry(22,{buffer:windowsPass.image}),
        entry(23,this.blockers),
      ]});
      this.cuts = this.device.createBindGroup({layout:foliage,entries:[
        entry(3,this.wrap),entry(11,mask.createView()),
      ]});
    }
    return this.lights;
  }
  group(tex,wrap,glow=this.white) {
    return this.device.createBindGroup({layout:this.layout,entries:[
      entry(0,tex.createView()), entry(1,wrap ? this.wrap : this.clamp),entry(2,glow.createView()),
    ]});
  }
  seated(cache,map,atlas) {
    map=map?.sharedAtlas ?? map;
    const base=this.map(cache,map);
    const record=base===this.plain ? this : cache.get(map);
    if (record.seatBase!==base || record.atlas!==atlas) {
      record.seatBase=base;
      record.atlas=atlas;
      record.portraits=this.group(record===this ? this.white : record.texture,false,atlas);
    }
    return record.portraits;
  }
  surface(cache,map,emissive) {
    map=map?.sharedAtlas ?? map;
    const base=this.map(cache,map);
    if (!emissive) return base;
    const glow=this.map(cache,emissive);
    if (glow===this.plain) return base;
    if (base===this.plain) {
      const aux=cache.get(emissive);
      return aux.solo?.source===glow ? aux.solo.group :
        (aux.solo={source:glow,group:this.group(this.white,false,aux.texture)}).group;
    }
    const record=cache.get(map);
    if (record.base!==base || record.glow!==glow) {
      record.base=base;
      record.glow=glow;
      record.lit=this.group(record.texture,map.wrapS===RepeatWrapping || map.wrapT===RepeatWrapping,
        cache.get(emissive).texture);
    }
    return record.lit;
  }
  // Only for decoded, opaque aerial photos. A full-size browser image copy
  // can stall the entire frame. Reuse a CPU canvas for one strip per pump.
  stagePhoto(cache,map) {
    const img=map.image;
    if (!img || img.width<1536 || typeof OffscreenCanvas==='undefined') return true;
    const record=cache.get(map);
    if (record.version===map.version && record.image===img) return true;
    const {width:w,height:h}=img, rows=Math.max(1,Math.floor(524288/w));
    try {
      if (this.strip?.canvas.width!==w || this.strip.canvas.height!==rows) {
        this.strip=new OffscreenCanvas(w,rows).getContext('2d',{alpha:false,willReadFrequently:true});
      }
      if (!record.partial || record.partial.image!==img || record.partial.version!==map.version) {
        record.texture?.destroy();
        record.srgb=map.colorSpace===SRGBColorSpace;
        record.mips=map.generateMipmaps;
        record.texture=this.create(w,h,record.srgb,1,record.mips);
        record.partial={image:img,version:map.version,y:0};
      }
      const {y}=record.partial, size=Math.min(rows,h-y);
      this.strip.drawImage(img,0,y,w,size,0,0,w,size);
      const pixels=this.strip.getImageData(0,0,w,size).data;
      this.device.queue.writeTexture({texture:record.texture,origin:[0,y]},pixels,{bytesPerRow:w*4},[w,size]);
      record.partial.y+=size;
      if (record.partial.y<h) return false;
      this.mips.generate(record.texture);
      record.group=this.group(record.texture,false);
      record.image=img;
      record.version=map.version;
      record.partial=null;
    } catch {
      // Leave the normal upload path available on restricted canvas contexts.
      record.partial=null;
      this.strip=null;
    }
    return true;
  }
  map(cache,map) {
    if (!map || map.isRenderTargetTexture || map.isCompressedTexture || map.isCubeTexture) return this.plain;
    const sheet = sheetCanvas(map);
    const cached = sheet && cache.get(map);
    if (cached && cached.version === map.version && cached.image === sheet) return cached.group;
    const img = map.image;
    if (!img?.width || !img.height || img.complete === false) return this.plain;
    const record = cached || cache.get(map);
    if (record.version === map.version && record.image === img) return record.group;
    const {width:w, height:h} = img;
    if (Math.max(w,h)>this.device.limits.maxTextureDimension2D) return this.plain;
    // Lazy canvas atlases must be populated before caching the upload version.
    map.userData?.prepareUpload?.();
    const channels=img.data && map.format===RGFormat ? 2 : img.data && map.format===RedFormat ? 1 : 4;
    if (img.data && (!(img.data instanceof Uint8Array) || img.data.length !== w*h*channels)) return this.plain;
    const srgb = map.colorSpace === SRGBColorSpace;
    const mips = map.generateMipmaps && !map.isVideoTexture;
    if (record.texture?.width !== w || record.texture?.height !== h || record.srgb !== srgb || record.mips !== mips || record.channels !== channels) {
      record.texture?.destroy();
      record.srgb = srgb;
      record.mips = mips;
      record.channels = channels;
      record.texture = this.create(w,h,srgb,1,mips,channels);
    }
    const tex = record.texture;
    record.version = map.version;
    record.image = img;
    try {
      if (img.data) {
        this.device.queue.writeTexture({texture:tex},img.data,{bytesPerRow:w*channels},[w,h]);
      } else {
        this.device.queue.copyExternalImageToTexture({source:img},{texture:tex},[w,h]);
        if (sheet) sheet.width = 0;
      }
      this.mips.generate(tex);
      record.group = this.group(tex,map.wrapS === RepeatWrapping || map.wrapT === RepeatWrapping);
    } catch {
      // A late-loading bitmap may already have been closed by its owner.
      if (sheet) record.image = null;
      record.group = this.plain;
    }
    return record.group;
  }
  dispose() {
    this.wood?.destroy();
    this.white.destroy();
    this.terrain.destroy();
    this.normals.destroy();
  }
}
