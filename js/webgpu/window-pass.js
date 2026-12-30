import { cameraDepth } from './view-depth.js';
import { vertexLayout } from './geometry.js';
import { rearMaxWidth } from './rear-view.js';
import { pointLayout } from './distant-lights.js';

const width=768, height=384;
const bytes=width*height*4;

// The main material already uses all 16 sampled textures on baseline devices.
// Keep both facade views and the smaller cabin image packed as RGBA8.
// The copy precedes the main pass in the same command buffer, without readback.
export class WindowPass {
  constructor(device,module,layout,prepare) {
    this.device=device;
    this.uniform=device.createBuffer({size:128,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.image=device.createBuffer({size:bytes*2+rearMaxWidth**2,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    this.color=device.createTexture({size:[width,height],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    this.view=this.color.createView();
    this.depth=device.createTexture({size:[width,height],format:cameraDepth,
      usage:GPUTextureUsage.RENDER_ATTACHMENT}).createView();
    this.pipelines=[];
    for (const paneSlot of [0,1,2]) prepare(this.pipelines,paneSlot,{
      label:paneSlot===2 ? 'Cabin mirror' : 'Building glass '+paneSlot,layout,
      vertex:{module,entryPoint:'paneVertex',buffers:[vertexLayout],constants:{paneSlot}},
      fragment:{module,entryPoint:'paneFragment',targets:[{format:'rgba8unorm'}],constants:{paneSlot}},
      depthStencil:{format:cameraDepth,depthWriteEnabled:true,depthCompare:'greater'},
    });
    prepare(this,'lamps',{
      label:'Cabin mirror lights',layout,
      vertex:{module,entryPoint:'rearLamp',buffers:[pointLayout]},
      fragment:{module,entryPoint:'rearGlow',targets:[{format:'rgba8unorm',blend:{
        color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'one',dstFactor:'one'},
      }}]},
      depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
    });
  }

  render(encoder,world) {
    const {active,params}=world.draws.windows;
    if(active.length || this.wasActive) this.device.queue.writeBuffer(this.uniform,0,params);
    this.wasActive=active.length>0;
    for(let i=0;i<active.length;i++) {
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view:this.view,clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}],
        depthStencilAttachment:{view:this.depth,depthClearValue:0,depthLoadOp:'clear',depthStoreOp:'discard'},
      });
      const rear=active[i].rear, slot=rear ? 2 : i;
      const w=rear ? active[i].width : width, h=rear ? w/4 : height;
      if(rear) pass.setViewport(0,0,w,h,0,1);
      pass.setPipeline(this.pipelines[slot]);
      pass.setBindGroup(1,world.lights);
      world.batch(pass,active[i].draws,false,false,active[i]);
      if(rear && world.draws.lenses.count) {
        pass.setPipeline(this.lamps);
        pass.setBindGroup(0,world.group);
        pass.setBindGroup(2,world.textures.map(world.cache,null));
        world.draws.lenses.draw(this.device,pass);
      }
      pass.end();
      encoder.copyTextureToBuffer({texture:this.color},
        {buffer:this.image,offset:slot*bytes,bytesPerRow:w*4},[w,h]);
    }
  }
}

export const windowShader=/* wgsl */ `
struct WindowView { plane:vec4f, crop:vec4f }
struct GlassViews { panes:array<WindowView,2>, rear:mat4x4f }
@group(1) @binding(21) var<uniform> glassViews:GlassViews;
@group(1) @binding(22) var<storage,read> panePixels:array<u32>;
override paneSlot:u32=0u;
// Separate wall slabs are thinner than a light probe. A dark probe from
// the room behind a slab must not replace the street-facing sky when
// the grid scrolls. Interior linings have a negative atlas rectangle.
fn wallSkylight(fill:vec3f,n:vec3f,cover:f32) -> vec3f {
  let k=frame.district.w*(1.-saturate(frame.iris.x));
  let open=.38+.49*cover;
  let diffuse=mix(frame.bounce.rgb,frame.ambient.rgb,.52+.42*n.y);
  let reflected=frame.sunlight.rgb*(.07*max(0.,frame.sun.y)*(1.-abs(n.y)));
  return mix(fill,max(fill,(diffuse+reflected)*open),k);
}
struct InGlass {
  @builtin(position) clip:vec4f,
  @location(0) position:vec3f,
  @location(1) normal:vec3f,
  @location(2) tint:vec3f,
  @location(3) uv:vec2f,
  @location(4) @interpolate(flat) index:u32,
  @location(5) info:vec4f,
  @location(6) emit:vec3f,
}
// Reuse animated poses and retained world transforms. Reflect the point
// before projection, retaining its original coordinates for illumination.
@vertex fn paneVertex(v:Vertex) -> InGlass {
  let item=items[v.index];
  let m=pose(v);
  let p=m*localPosition(v);
  var side=1.;
  var clip:vec4f;
  if(paneSlot==2u) {
    clip=glassViews.rear*p;
    clip.z=(clip.w-clip.z)*.5;
  } else {
    let view=glassViews.panes[min(1u,paneSlot)];
    side=dot(view.plane,p);
    let reflected=p.xyz-2.*side*view.plane.xyz;
    clip=project(frame.view*vec4f(reflected,1.));
    clip=vec4f(clip.xy*view.crop.xy+view.crop.zw*clip.w,clip.zw);
  }
  let rot=mat3x3f(m[0].xyz,m[1].xyz,m[2].xyz);
  let scale=vec3f(dot(rot[0],rot[0]),dot(rot[1],rot[1]),dot(rot[2],rot[2]));
  let normal=rot*(v.normal.xyz/max(vec3f(.000001),scale));
  let col=mix(vec3f(1.),v.color.rgb,item.flags.x);
  var tint=col*item.color.rgb;
  var uv=v.uv*item.uv.xy+item.uv.zw+v.uv.yx*item.more.xy;
  if (item.more.z>0.) { uv.y=1.-uv.y; }
  let kind=item.surface.w;
  if (kind==2.) { tint=mix(col,item.color.rgb,v.paint.x); }
  if ((kind==12. || kind==13.) && v.uv.y<.5) { tint=col; }
  if (((kind==12. || kind==13.) && v.uv.y>.5) || (kind==10. && v.uv.x<.5)) {
    tint=treePigment(item)*col;
  }
  if (kind==10. && v.uv.x>.5) { tint=vec3f(.084,.056,.031); }
  if (kind==FRONT_LINDEN || (kind==FRONT_FOLIAGE && v.uv.y>=0.)) { tint=streetLeaf(tint,item); }
  var emit=vec3f(v.normal.w,f32(v.joints.w)/255.,v.weights.x);
  if (kind==SIGNAL && signalLit(v.paint.x,item.more.x)) {
    tint=vec3f(v.joints.xyz)/255.;
    emit=v.weights.rgb*signalPower(item.more.y);
  }
  return InGlass(clip,p.xyz,normal,tint,uv,v.index,
    vec4f(side,v.paint,select(f32(v.joints.y)/64.,v.position.w,kind==3.)),emit);
}
@fragment fn paneFragment(v:InGlass) -> @location(0) vec4f {
  let item=items[v.index];
  let kind=item.surface.w;
  let tex=textureSample(albedo,texSampler,v.uv);
  let panelPixel=fwidth(v.uv);
  let leafUV=vec2f(v.info.y,1.-v.info.z);
  let dx=dpdx(leafUV);
  let dy=dpdy(leafUV);
  // Two-sided curtain walls can recess both skins farther than the wall
  // thickness. Neither skin should mask the street from the reflected eye.
  let clearance=select(.025,.39,kind==14. || kind==15.);
  if (v.info.x<clearance || tex.a<item.surface.z) { discard; }
  if (item.flags.y< -1. && passageOpening(item.flags.y,v.position)) { discard; }
  if (kind==3. && v.info.w==7. && v.uv.y>.55 && fenceGap(v.uv,panelPixel)) { discard; }
  if ((kind==10. || kind==12. || kind==13.) && treeHidden(v.clip.xy,kind,-item.glow.w)) { discard; }
  var base=tex.rgb*v.tint;
  if (kind==13. && v.info.y>=0.) {
    if (textureSampleGrad(leafAlpha,repeatSampler,leafUV,dx,dy).g<.41) { discard; }
    base*=textureSampleGrad(foliage,repeatSampler,leafUV,dx,dy).rgb*vec3f(14.,7.5,21.);
  }
  if (kind==2.) {
    base=v.tint;
    if (v.info.w>=2.) { base=vec3f(.05,.085,.12); }
  }
  let n=normalize(v.normal+vec3f(0.,1e-8,0.));
  var direct=max(dot(n,frame.sun.xyz),0.);
  if (frame.sun.w>0. && item.more.w>0. && direct>.0) { direct*=shadowAt(v.position,n); }
  let sky=mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5);
  var rgb=base*(sky+frame.sunlight.rgb*direct)*.31831;
  if(paneSlot==2u && frame.ambient.w>.05) {
    let pool=localLight(v.position,n,reflect(normalize(v.position),n),frame.weather.y*.42,0.);
    rgb+=base*(pool.diffuse*.31831+vec3f(.035,.045,.065)*frame.ambient.w)+pool.specular;
  }
  if (kind==1.) { rgb=base; }
  if (kind==SIGNAL && signalLit(round(v.info.y),item.more.x)) { rgb=litSignal(v.emit,rgb,base); }
  if (kind!=2. && kind!=4. && kind!=14. && kind!=15.) { rgb+=item.glow.rgb; }
  if (kind==14.) { rgb+=vec3f(1.,.74,.42)*v.uv.y*frame.daylight.y*smoothstep(.1,.7,frame.daylight.x); }
  if (kind==2.) {
    let on=select(item.glow.x*mix(1.,frame.lamps.w,v.emit.z),1.,item.glow.x>1.);
    let signal=round(v.emit.x*(127./28.));
    let tail=select(0.,on*frame.lamps.y,signal==1.);
    let brake=select(0.,item.glow.y*frame.lamps.z,signal==2.);
    rgb+=vec3f(.887,.922,1.)*on*v.emit.y*frame.lamps.x
      +vec3f(1.,.0116,.0052)*tail+vec3f(1.,.023,.01)*brake;
  }
  // Store square-root radiance for precision in dark reflections. Clear
  // pixels are sky holes, not black silhouettes.
  return vec4f(sqrt(clamp(rgb*.5,vec3f(0.),vec3f(1.))),1.);
}

// A headlight strip can be narrower than a single rear pixel. Draw the
// live vehicle lens points against the same depth as the reflected cars.
@vertex fn rearLamp(@location(0) point:vec4f,@location(1) tint:vec3f,@builtin(vertex_index) id:u32) -> Speck {
  let st=array<vec2f,6>(vec2f(-1.,1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(1.,-1.))[id];
  let p=point.xyz;
  var clip=glassViews.rear*vec4f(p-.14*normalize(p),1.);
  clip.z=(clip.w-clip.z)*.5;
  clip+=vec4f(st*vec2f(1.,4.)*clamp(.24,.016*clip.w,.038*max(clip.w,1.)),0.,0.);
  let color=select(vec3f(.9,.95,1.),vec3f(.76,.11,.06),point.w>3.5);
  let gain=frame.lamps.w*(tint.x+.5*tint.y)*(1.-smoothstep(24.,82.,clip.w));
  return Speck(clip,st,vec4f(color*gain,1.));
}
@fragment fn rearGlow(v:Speck) -> @location(0) vec4f {
  let d=dot(v.st,v.st);
  let power=exp2(-9.*d)+.14*exp2(-3.*d);
  return vec4f(v.tint.rgb*power,0.);
}

fn paneTap(id:u32) -> vec4f {
  let s=unpack4x8unorm(panePixels[id]);
  return vec4f(2.*s.rgb*s.rgb,s.a);
}
fn glassSample(pos:vec2f,offset:u32,stride:u32) -> vec4f {
  let cell=vec2u(pos);
  let id=offset+cell.x+cell.y*stride;
  let t=fract(pos);
  let a=mix(paneTap(id),paneTap(id+1u),t.x);
  let b=mix(paneTap(id+stride),paneTap(id+stride+1u),t.x);
  return mix(a,b,t.y);
}
fn rearSample(st:vec2f,w:f32) -> vec4f {
  let size=vec2f(w,w*.25);
  let pos=clamp(st*size-.5,vec2f(0.),size-1.001);
  return glassSample(pos,${bytes/2}u,u32(w));
}
fn reflectedWindow(p:vec3f,n:vec3f,distort:vec2f,ray:vec3f,sky:vec3f,reach:f32) -> vec3f {
  for(var i=0u;i<2u;i++) {
    let view=glassViews.panes[i];
    if (view.plane.w<=0.) { break; }
    let distance=abs(dot(view.plane,vec4f(p,1.)));
    if (distance>.38 || dot(n,view.plane.xyz)<.992) { continue; }
    // Two recessed panes can both pass the plane tolerance. Their screen
    // coverage changes as we pass them. Never use score order as depth.
    let other=glassViews.panes[1u-i].plane;
    if (other.w>0. && dot(n,other.xyz)>=.992 && abs(dot(other,vec4f(p,1.)))<distance) { continue; }
    let clip=frame.view*vec4f(p,1.);
    let ndc=(clip.xy/clip.w)*view.crop.xy+view.crop.zw;
    let st=ndc*vec2f(.5,-.5)+.5;
    if(any(st<vec2f(0.)) || any(st>vec2f(1.))) { continue; }
    let pos=clamp(st*vec2f(${width}.,${height}.)-.5+distort,vec2f(0.),vec2f(${width-2}.,${height-2}.));
    let hit=glassSample(pos,i*${width*height}u,${width}u);
    let edge=min(st,1.-st)*vec2f(${width}.,${height}.);
    let fade=(1.-smoothstep(.15,.38,distance))*(1.-smoothstep(43.,62.,length(p)))
      *smoothstep(0.,3.,min(edge.x,edge.y));
    // The local view already contains the trees and buildings. Do not
    // project their coarse height fields a second time into clear gaps.
    let live=hit.rgb+sky*(1.-hit.a);
    if (fade>=1.) { return live; }
    return mix(cityReflection(p+n*.38,ray,sky,reach),live,fade);
  }
  return cityReflection(p+n*.38,ray,sky,reach);
}
`;
