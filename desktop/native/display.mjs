import {createCanvas,ImageData} from '@napi-rs/canvas';
import {writeFileSync} from 'node:fs';
import {pixels} from './host.mjs';

// The game produces its ordinary final WebGPU texture. Add a native HUD and
// present it directly. CPU readback is used exclusively by the PNG test.
const shader=`
@group(0) @binding(0) var tex:texture_2d<f32>;
@group(0) @binding(1) var hud:texture_2d<f32>;
@group(0) @binding(2) var linear:sampler;
struct Vertex { @builtin(position) p:vec4f, @location(0) uv:vec2f }
@vertex fn vertex(@builtin(vertex_index) i:u32)->Vertex {
  let uv=vec2f(f32((i<<1)&2),f32(i&2));
  return Vertex(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv);
}
@fragment fn fragment(in:Vertex)->@location(0) vec4f {
  let scene=textureSampleLevel(tex,linear,in.uv,0.);
  let layer=textureSampleLevel(hud,linear,in.uv,0.);
  return vec4f(mix(scene.rgb,layer.rgb,layer.a),1.);
}`;

export class Display{
  constructor(win,binding,selected,capture){
    this.win=win;
    const {device}=selected;
    this.device=device;
    this.format=selected.api.getPreferredCanvasFormat();
    const caps=binding.getWindowCapabilities({window:win,device});
    this.mode=caps.presentModes.includes('immediate')?'immediate':'fifo';
    const usage=GPUTextureUsage.RENDER_ATTACHMENT | (capture?GPUTextureUsage.COPY_SRC:0);
    this.surface=binding.renderGPUDeviceToWindow({window:win,device,usage,presentMode:this.mode,format:this.format});
    const module=device.createShaderModule({code:shader,label:'ATC native display'});
    this.pipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint:'fragment',targets:[{format:this.format}]}});
    this.overlay=device.createTexture({size:[1280,720],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    this.sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
    this.allocate(1280,720);
    this.serial=0;
    this.uploads=0;
    win.on('resize',()=>{this.changed=true;});
  }
  allocate(width,height){
    const d=this.device;
    this.scene?.destroy();
    this.scene=d.createTexture({size:[width,height],format:this.format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    this.group=d.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:this.scene.createView()},{binding:1,resource:this.overlay.createView()},
      {binding:2,resource:this.sampler}]});
  }
  configure({device,format}){
    if(device!==this.device||format!==this.format)throw Error('WebGPU device mismatch');
    device.queue.copyExternalImageToTexture=({source},dst,[w,h])=>{
      device.queue.writeTexture(dst,pixels(source,w,h),{bytesPerRow:w*4},[w,h]);
      this.uploads++;
    };
  }
  getCurrentTexture(){
    this.serial++;
    return this.scene;
  }
  unconfigure(){
    this.scene.destroy();
    this.overlay.destroy();
  }
  updateHud(g,full){
    const update=(y,h)=>this.device.queue.writeTexture({texture:this.overlay,origin:[0,y]},
      g.getImageData(0,y,1280,h).data,{bytesPerRow:5120},[1280,h]);
    if(full)update(0,720);
    else { update(0,88); update(524,196); }
  }
  present(capture=false){
    const {win,device,surface}=this;
    if(this.changed){surface.resize();this.changed=false;}
    const target=surface.getCurrentTexture();
    const w=target.width,h=target.height;
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]});
    const k=Math.min(w/1280,h/720);
    pass.setViewport((w-1280*k)/2,(h-720*k)/2,1280*k,720*k,0,1);
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0,this.group);
    pass.draw(3);
    pass.end();
    if(capture){
      const stride=Math.ceil(w/64)*256;
      const buffer=device.createBuffer({size:stride*h,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      encoder.copyTextureToBuffer({texture:target},{buffer,bytesPerRow:stride},[w,h]);
      this.readback={buffer,stride,w,h};
    }
    device.queue.submit([encoder.finish()]);
    surface.swap();
  }
  async save(path){
    const {buffer,stride,w,h}=this.readback;
    await buffer.mapAsync(GPUMapMode.READ);
    const raw=new Uint8Array(buffer.getMappedRange());
    const data=new Uint8ClampedArray(w*h*4);
    for(let i=0;i<h;i++)data.set(raw.subarray(i*stride,i*stride+w*4),i*w*4);
    buffer.unmap();buffer.destroy();
    if(this.format==='bgra8unorm')for(let i=0;i<data.length;i+=4){
      const b=data[i];data[i]=data[i+2];data[i+2]=b;
    }
    const colors=new Set();
    for(let i=Math.floor(h/5);i<h*.7;i+=3)for(let j=0;j<w;j+=3){
      const n=(i*w+j)*4;
      colors.add(data[n]*65536+data[n+1]*256+data[n+2]);
    }
    if(colors.size<800)throw Error('Empty game surface');
    const out=createCanvas(w,h);
    out.getContext('2d').putImageData(new ImageData(data,w,h),0,0);
    writeFileSync(path,out.toBuffer('image/png'));
  }
}
