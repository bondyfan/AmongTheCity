import { WORLD_SAMPLES } from './world-samples.js';

// Draw only when rubber or steam is visible. The opaque depth is now
// readable, so each ray can end on the actual wheel, bodywork or road.
export class TyreVolume {
  constructor(renderer, prepare, format, blend) {
    const {device, module, dataLayout, lightLayout} = renderer;
    this.layout = device.createBindGroupLayout({entries:[{
      binding:3, visibility:GPUShaderStage.FRAGMENT,
      texture:{sampleType:'depth', multisampled:WORLD_SAMPLES > 1},
    }]});
    // HDR alpha encodes the car's reflection direction and wet pavement.
    // Use source alpha for colour only, preserving those packed values.
    const writeMask=GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE;
    prepare(this,'pipeline',{
      layout:device.createPipelineLayout({bindGroupLayouts:[dataLayout,lightLayout,this.layout]}),
      vertex:{module,entryPoint:'tyreVertex'},
      fragment:{module,entryPoint:'tyreFragment',targets:[{format,blend,writeMask}]},
    });
  }

  render(encoder, renderer) {
    const draw=this.batch;
    if (!draw) return;
    this.batch=null;
    const {device, depth, post, group, lights}=renderer;
    if (depth !== this.depth) {
      this.depth=depth;
      this.view=device.createBindGroup({layout:this.layout,entries:[{binding:3,resource:depth.createView()}]});
    }
    const pass=encoder.beginRenderPass({label:'Tyre smoke',
      colorAttachments:[{view:post.sceneView,loadOp:'load',storeOp:'store'}]});
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0,group);
    pass.setBindGroup(1,lights);
    pass.setBindGroup(2,this.view);
    pass.draw(6,draw.count,0,draw.first);
    pass.end();
  }
}

export const tyreVolumeShader = /* wgsl */ `
@group(2) @binding(3) var tyreDepth: ${WORLD_SAMPLES===1 ? 'texture_depth_2d' : 'texture_depth_multisampled_2d'};
struct TyreRay {
  @builtin(position) clip:vec4f,
  @location(0) at:vec3f,
  @location(1) @interpolate(flat) index:u32,
}
@vertex fn tyreVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> TyreRay {
  let m=items[i].model;
  let corner=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),
                            vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[v];
  // The quad bounds the volume. Its orientation never drives the texture.
  let at=m[3].xyz+.61*(corner.x*m[0].xyz+corner.y*m[1].xyz);
  return TyreRay(project(frame.view*vec4f(at,1.)),at,i);
}

fn tyreNoise(p:vec3f) -> f32 {
  let f=fract(p.z);
  let a=p.xy+floor(p.z)*vec2f(13.,29.);
  return mix(noise(a),noise(a+vec2f(13.,29.)),f*f*(3.-2.*f));
}

@fragment fn tyreFragment(v:TyreRay) -> @location(0) vec4f {
  let item=items[v.index];
  let centre=item.model[3].xyz;
  let radius=item.surface.x;
  let ray=normalize(v.at);
  let mid=dot(centre,ray);
  let offset=mid*ray-centre;
  let chord2=radius*radius-dot(offset,offset);
  if (chord2<=0. || mid+radius<=.35) { discard; }
  let chord=sqrt(chord2);
  let raw=textureLoad(tyreDepth,vec2i(v.clip.xy),0);
  let hit=frame.aerial.x/(raw+frame.aerial.y)*length(v.at)*v.clip.w;
  var lo=max(-chord,.35-mid);
  var hi=min(chord,hit-mid);
  // Clip against the tangent at the contact even beyond the edge of a bank.
  let ground=vec3f(-item.glow.y,1.,-item.glow.z);
  let y=item.glow.x+dot(ground,offset);
  let dy=dot(ground,ray);
  if (dy>.0001) { lo=max(lo,-y/dy); }
  if (dy<-.0001) { hi=min(hi,-y/dy); }
  if (hi<=lo) { discard; }

  // Analytic integral of 1-r² over the visible section of the sphere.
  let len=(hi-lo)*(chord2-(hi*hi+lo*hi+lo*lo)/3.)/(radius*radius*radius);
  let t=(lo+hi)*.5;
  let p=ray*(mid+t);
  let altitude=y+t*dy;
  let age=item.glow.w;
  let seed=item.more.z;
  let dp=(offset+t*ray)/radius;
  // Large rolls share the moving air mass. Small folds peel away with
  // each particle, independent of the viewing direction.
  let air=p-item.uv.xyz;
  let flow=vec3f(.8*air.x+.6*air.z,air.y,.8*air.z-.6*air.x)*2.65;
  let roll=tyreNoise(flow);
  let curl=flow.yzx*2.46+vec3f(1.7,-2.1,1.3)*roll;
  let fold=tyreNoise(curl);
  let filament=tyreNoise(flow.zxy*6.37+vec3f(2.2,-1.7,1.3)*fold);
  let wisp=noise(vec2f(dp.x+.63*dp.z,dp.y-.54*dp.z)*6.3+item.flags.xy*.45
                 +vec2f(seed+fold,age+roll));
  let f=.36*roll+.29*fold+.19*filament+.16*wisp;
  let density=.085+1.94*smoothstep(.35,.68,f);
  let tau=item.color.a*len*density*smoothstep(.005,.12,altitude)*smoothstep(.42,1.95,mid);
  if (tau<.001) { discard; }

  let up=vec3f(0.,1.,0.);
  var sun=1.;
  if (frame.sun.w>0.) { sun=shadowAt(p,up); }
  let toward=max(0.,dot(ray,frame.sun.xyz));
  let rim=clamp(.5+.54*dot(dp,frame.sun.xyz)+.61*(fold-roll)+.46*(filament-.5),0.,1.);
  let sky=mix(frame.bounce.rgb,frame.ambient.rgb,.71+.25*smoothstep(.02,1.2,altitude));
  let beam=frame.sunlight.rgb*sun*(.18+.54*rim+.29*toward*toward);
  let daylight=sky+beam;
  let neutral=dot(daylight,vec3f(.21,.72,.07));
  var light=mix(daylight,vec3f(.93,1.,1.14)*neutral,.69);
  if (frame.bounce.w+frame.district.z>0.) {
    light+=localLight(p,up,vec3f(0.),0.,0.).diffuse;
  }
  let colour=item.color.rgb*light*(.246+.10*rim)*(1.-.16*f);
  return vec4f(throughAir(underRoof(p,colour),mid,1.),1.-exp(-tau));
}
`;
