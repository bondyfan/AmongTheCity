import { cells, probes, spacing } from './gi-grid.js';

// Each texel stores irradiance for one axis, premultiplied by probe validity.
// Stacking the six volumes leaves the interpolation to the texture hardware.
export const giShader = /* wgsl */ `
const VOXELS = vec3i(${cells});
const PROBES = vec3i(${probes});
const SPACING = ${spacing}.;
@group(1) @binding(15) var irradiance:texture_3d<f32>;
@group(1) @binding(17) var<storage,read_write> inject:array<atomic<u32>>;
@group(1) @binding(18) var<storage,read> voxelMap:array<u32>;
@group(1) @binding(19) var solution:texture_storage_3d<rgba16float,write>;
@group(1) @binding(20) var<storage,read> directions:array<vec4f>;

fn address(p:vec3i) -> u32 {
  return u32(p.x+VOXELS.x*(p.y+VOXELS.y*p.z));
}
fn outside(p:vec3i) -> bool {
  return any(p<vec3i(0)) || any(p>=VOXELS);
}

struct Surface {
  @builtin(position) clip:vec4f,
  @location(0) local:vec3f,
  @location(1) normal:vec3f,
  @location(2) tint:vec3f,
  @location(3) uv:vec2f,
  @location(4) @interpolate(flat) index:u32,
}
// Rasterise the three orthogonal projections without a depth test. An
// overpass and the street underneath it must both make it into the volume.
@vertex fn voxelVertex(input:Vertex) -> Surface {
  var v=input;
  v.index=input.index/3u;
  let axis=input.index%3u;
  let item=items[v.index];
  let model=pose(v);
  let p=(model*localPosition(v)).xyz-frame.gi.xyz;
  let q=p/vec3f(VOXELS)*2.-1.;
  let clip=select(select(q.xz,q.xy,axis==1u),q.zy,axis==2u);
  let m=mat3x3f(model[0].xyz,model[1].xyz,model[2].xyz);
  let n=m*(v.normal.xyz/max(vec3f(1e-14),vec3f(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  let col=mix(vec3f(1.),v.color.rgb,item.flags.x);
  var tint=col*item.color.rgb;
  var uv=v.uv*item.uv.xy+item.uv.zw+v.uv.yx*item.more.xy;
  if (item.more.z>0.) { uv.y=1.-uv.y; }
  if (item.surface.w==2.) { tint=mix(col,item.color.rgb,v.paint.x); }
  // A one-metre irradiance voxel would close every opening in a wire panel.
  if (item.surface.w==3. && v.position.w==7. && v.uv.y>.55 && v.uv.x<.5) {
    return Surface(vec4f(0.,0.,-1.,1.),p,n,tint,uv,v.index);
  }
  return Surface(vec4f(clip,.5,1.),p,n,tint,uv,v.index);
}

@fragment fn voxelFragment(v:Surface) -> @location(0) vec4f {
  let cell=vec3i(floor(v.local));
  let tex=textureSample(albedo,texSampler,v.uv);
  let item=items[v.index];
  if (outside(cell) || tex.a<item.surface.z) { discard; }
  if (item.surface.w==10. && -item.glow.w>=.5) { discard; }
  let kind=item.surface.w;
  var colour=v.tint*select(tex.rgb,vec3f(1.),kind==2.);
  let n=normalize(v.normal+vec3f(0.,1e-8,0.));
  let up=max(n.y,0.);
  let pavement=kind==3. || kind==11.;
  if (pavement) {
    colour=mix(colour*(1.-.33*frame.weather.y),vec3f(.72,.79,.87),up*frame.weather.x);
  }
  colour*=1.-.65*clamp(item.surface.y,0.,1.);
  let an=abs(n);
  let face=select(select(2u,0u,an.x>=an.z),1u,an.y>=max(an.x,an.z));
  let side=face*2u+u32(n[face]<0.);
  let light=max(0.,dot(n,frame.sun.xyz))*shadowAt(v.local+frame.gi.xyz,n);
  // One atomic transaction for the whole sample. A road wins over the
  // aerial ground below it, solid walls and vehicles win over the road.
  let priority=select(3u,select(2u,1u,kind==11.),pavement);
  let c=vec3u(round(sqrt(clamp(colour,vec3f(0.),vec3f(.85)))*63.));
  let value=(priority<<30u)|(u32(round(light*255.))<<22u)|(side<<18u)|(c.b<<12u)|(c.g<<6u)|c.r;
  atomicMax(&inject[address(cell)],value);
  return vec4f(0.);
}

fn atlas(q:vec3f,face:u32) -> vec3f {
  return vec3f(q.x,(q.y+f32(face))/6.,q.z);
}
fn probeUV(p:vec3f) -> vec3f {
  let edge=.5/vec3f(PROBES);
  return clamp(p/vec3f(VOXELS),edge,1.-edge);
}
fn probeLighting(p:vec3f,n:vec3f,fallback:vec3f) -> vec3f {
  let local=p-frame.gi.xyz;
  let edge=min(local,vec3f(VOXELS)-local);
  let strength=frame.gi.w*smoothstep(1.,13.,min(edge.x,edge.z))*smoothstep(1.,7.,edge.y);
  if (strength<.001) { return fallback; }
  let q=probeUV(local+n*1.23);
  let side=select(vec3u(0,2,4),vec3u(1,3,5),n<vec3f(0.));
  let w=n*n;
  let e=textureSampleLevel(irradiance,repeatSampler,atlas(q,side.x),0.)*w.x+
        textureSampleLevel(irradiance,repeatSampler,atlas(q,side.y),0.)*w.y+
        textureSampleLevel(irradiance,repeatSampler,atlas(q,side.z),0.)*w.z;
  return mix(fallback,e.rgb/max(e.a,.04),strength*smoothstep(.04,.44,e.a));
}

// The previous solution supplies diffuse light incident on a hit. It is
// indexed in world space even on the first frame after a grid scroll.
// Radiometry here is pi * radiance, so Lambertian reflection is albedo * E.
fn traceBounce(start:vec3f,ray:vec4f) -> vec3f {
  let stride=ray.xyz*ray.w;
  var q=start;
  for (var j=0;j<32;j++) {
    q+=stride;
    let cell=vec3i(floor(q));
    if (outside(cell)) { break; }
    let h=voxelMap[address(cell)];
    if (h==0u) { continue; }
    let side=(h>>18u)&7u;
    var n=vec3f(0.);
    n[side/2u]=select(1.,-1.,(side&1u)!=0u);
    let tint=vec3f(vec3u(h,h>>6u,h>>12u)&vec3u(63))/63.;
    let beam=f32((h>>22u)&255u)/255.;
    let previous=vec3f(cell)+.5+n*1.5+frame.scroll.xyz*SPACING;
    var fill=mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5);
    if (frame.scroll.w>=0. && !outside(vec3i(floor(previous)))) {
      let e=textureSampleLevel(irradiance,repeatSampler,atlas(probeUV(previous),side),0.);
      fill=mix(fill,e.rgb/max(e.a,.05),smoothstep(.05,.4,e.a));
    }
    // A back wall blocks the ray but cannot transmit its sunlit front.
    let facing=select(.13,1.,dot(n,ray.xyz)<=.02);
    return tint*tint*(frame.sunlight.rgb*beam+fill)*facing;
  }
  return select(frame.bounce.rgb,frame.ambient.rgb,ray.y>=0.);
}

@compute @workgroup_size(4,4,4)
fn propagate(@builtin(global_invocation_id) id:vec3u) {
  let p=vec3i(id);
  let old=p+vec3i(frame.scroll.xyz);
  let valid=frame.scroll.w>=0. && all(old>=vec3i(0)) && all(old<PROBES);
  let update=!valid || ((id.x+id.z*3u+id.y*2u)&3u)==u32(frame.scroll.w);
  var energy:array<vec3f,6>;
  var weight:array<f32,6>;
  let centre=(vec3f(p)+.5)*SPACING;
  let free=voxelMap[address(vec3i(centre))]==0u;
  if (update && free) {
    for (var i=0u;i<arrayLength(&directions);i++) {
      let ray=directions[i];
      let e=traceBounce(centre,ray);
      for (var j=0u;j<3u;j++) {
        let side=j*2u+u32(ray[j]<0.);
        energy[side]+=e*abs(ray[j]);
        weight[side]+=abs(ray[j]);
      }
    }
  }
  for (var face=0;face<6;face++) {
    let offset=vec3i(0,face*PROBES.y,0);
    var result=vec4f(0.);
    if (valid) { result=textureLoad(irradiance,old+offset,0); }
    if (update) {
      let measured=vec4f(energy[face]/max(.001,weight[face]),f32(free));
      result=mix(measured,result,select(0.,.32,valid));
    }
    textureStore(solution,p+offset,result);
  }
}
`;
