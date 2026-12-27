// Sample the previous level in linear light. This also handles sRGB bitmaps
// and odd-sized images without a CPU readback or a second copy of the atlas.
const mipShader = /* wgsl */ `
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;
struct Corner { @builtin(position) clip:vec4f, @location(0) uv:vec2f }
@vertex fn corner(@builtin(vertex_index) id:u32) -> Corner {
  let p = vec2f(f32((id<<1u)&2u),f32(id&2u));
  return Corner(vec4f(p*2.-1.,0.,1.),vec2f(p.x,1.-p.y));
}
@fragment fn downsample(v:Corner) -> @location(0) vec4f {
  return textureSampleLevel(source,linear,v.uv,0.);
}
`;

export class Mipmaps {
  pipelines = new Map();
  constructor(device,sampler) {
    this.device = device;
    this.module = device.createShaderModule({code:mipShader});
    this.sampler = sampler;
  }
  generate(texture, layers=texture.depthOrArrayLayers) {
    if (texture.mipLevelCount === 1) return;
    const {device,module} = this, {format} = texture;
    let pipeline = this.pipelines.get(format);
    if (!pipeline) {
      pipeline = device.createRenderPipeline({layout:'auto',
        vertex:{module,entryPoint:'corner'},
        fragment:{module,entryPoint:'downsample',targets:[{format}]},
      });
      this.pipelines.set(format,pipeline);
    }
    const layout = pipeline.getBindGroupLayout(0);
    const encoder = device.createCommandEncoder();
    for(let i=0; i<layers; i++) {
      const view = level => texture.createView({dimension:'2d',baseArrayLayer:i,arrayLayerCount:1,
        baseMipLevel:level,mipLevelCount:1});
      let previous = view(0);
      for(let j=1; j<texture.mipLevelCount; j++) {
        const next = view(j);
        const pass = encoder.beginRenderPass({colorAttachments:[{view:next,loadOp:'clear',storeOp:'store'}]});
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,device.createBindGroup({layout,entries:[
          {binding:0,resource:previous},{binding:1,resource:this.sampler},
        ]}));
        pass.draw(3);
        pass.end();
        previous = next;
      }
    }
    device.queue.submit([encoder.finish()]);
  }
}
