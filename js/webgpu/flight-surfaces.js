import { WORLD_SAMPLES } from './world-samples.js';
import { vertexLayout } from './geometry.js';
import { cameraDepth } from './view-depth.js';

export function flightPipeline(renderer,name,format) {
  const {device,module,layout,pipelines}=renderer;
  if (!pipelines.has(name)) {
    const runway=name==='runway';
    const target={format};
    if (runway) {
      // The runway multiplies the lit asphalt, leaving the underlying
      // reflection mask and the depth of paint and tyres untouched.
      target.blend={color:{srcFactor:'dst',dstFactor:'zero'},alpha:{srcFactor:'zero',dstFactor:'one'}};
      target.writeMask=GPUColorWrite.RED|GPUColorWrite.GREEN|GPUColorWrite.BLUE;
    }
    pipelines.set(name,device.createRenderPipeline({
      label:name,layout,
      vertex:{module,entryPoint:name+'Vertex',buffers:[vertexLayout]},
      fragment:{module,entryPoint:name+'Fragment',targets:[target]},
      multisample:{count:WORLD_SAMPLES},
      depthStencil:{format:cameraDepth,depthWriteEnabled:!runway,depthCompare:'greater-equal'},
    }));
  }
  return pipelines.get(name);
}

export const runwayShader = /* wgsl */ `
struct RunwayPoint {
  @builtin(position) clip:vec4f,
  @location(0) relative:vec3f,
  @location(1) metres:vec2f,
  @location(2) @interpolate(flat) strength:f32,
}
@vertex fn runwayVertex(v:Vertex) -> RunwayPoint {
  let item=items[v.index];
  let p=item.model*vec4f(v.position.xyz+vec3f(0.,.008,0.),1.);
  return RunwayPoint(project(frame.view*p),p.xyz,v.uv,item.color.x);
}
fn runwayGrain(m:vec2f) -> f32 {
  return textureSample(albedo,texSampler,m/256.).r-.5;
}
@fragment fn runwayFragment(v:RunwayPoint) -> @location(0) vec4f {
  let p=v.metres;
  let amount=v.strength*(1.-smoothstep(100.,235.,length(v.relative)));
  let width=fwidth(p.y);
  let fleck=runwayGrain(p*24.);
  let rough=runwayGrain(p*4.3);
  let swath=runwayGrain(p*vec2f(.17,1.3));
  let grit=runwayGrain(p*vec2f(.32,8.5));
  let wear=runwayGrain(p*vec2f(.037,.35));
  let side=p.y+.025*rough+.012*fleck;
  let row=floor(side/4.7);
  let bay=floor((p.x+.12*swath)/39.+row*.287);
  let age=textureSampleLevel(albedo,texSampler,(vec2f(bay,row)+.5)/256.,0.).r-.5;
  let seam=abs(fract(side/4.7+.5)-.5)*4.7;
  let joint=(1.-smoothstep(.012,.06+width,seam))*min(1.,.08/max(.001,width));
  let stones=.97+.42*fleck+.27*rough+.39*grit+.24*age+.29*swath+.13*wear;
  let e=abs(p.y);
  let offset=abs(e-4.45+.22*wear);
  let tyre=runwayGrain(p*vec2f(.052,4.7));
  let tread=runwayGrain(p*vec2f(.11,12.));
  let pair=1.-smoothstep(.07,.22+width,abs(offset-.46));
  let marks=(1.-smoothstep(.65,5.6,offset))*(.25+.36*tyre+.31*tread+.22*pair)
    +(1.-smoothstep(0.,2.8,e))*(.12+.18*tyre);
  let tar=clamp(stones-.28*joint-marks,.37,1.52);
  let hue=mix(vec3f(1.),vec3f(1.13,1.02,.92),saturate(.65+wear+age));
  return vec4f(mix(vec3f(1.),tar*hue,amount),1.);
}
`;
