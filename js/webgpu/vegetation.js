import { WORLD_SAMPLES } from './world-samples.js';

export const vegetation = /* wgsl */ `
// A stationary sub-sample threshold. No time, depth or local coordinates:
// even a billboard pushed in front of its stem must use the same partition.
fn treeNoise(pixel:vec2f) -> f32 {
  return fract(52.982*fract(dot(floor(pixel),vec2f(.06711056,.00583715))));
}
fn treeHidden(pixel:vec2f, kind:f32, solid:f32) -> bool {
  return (kind==12.) != (treeNoise(pixel)<solid);
}
struct TreePixel {
  @location(0) color:vec4f,
  @builtin(sample_mask) mask:u32,
}
@fragment fn treeFragment(v:Varying, @builtin(front_facing) front:bool) -> TreePixel {
  let color=shade(v,front);
  ${WORLD_SAMPLES === 1 ? `
  if (surfaceFlags.w==0u) {
    if (surfaceFlags.z!=0u && color.a<=treeNoise(v.clip.xy)) { discard; }
    return TreePixel(color,1u);
  }` : ''}
  let item=items[v.index];
  let noise=treeNoise(v.clip.xy);
  let taken=u32(f32(worldSamples)*(-item.glow.w)+noise);
  let low=(1u<<taken)-1u;
  var mask=low;
  if (item.surface.w!=12.) {
    // Apply atlas edge coverage only within the samples left by the model.
    let available=worldSamples-taken;
    let covered=u32(f32(available)*saturate(color.a)+noise);
    mask=((1u<<covered)-1u)<<taken;
  }
  // Fade individual crowns into the measured canopy before the next
  // island tile loses its trees. The band is disabled at street level.
  let band=frame.islandBand;
  if (band.z>0.) {
    let d=max(abs(v.position.x),abs(v.position.z));
    let share=1.-band.z*smoothstep(band.x,band.y,d);
    mask&=(1u<<min(worldSamples,u32(share*f32(worldSamples)+noise)))-1u;
  }
  return TreePixel(color,mask);
}
fn underTrees(p:vec3f) -> f32 {
  let map=frame.canopy;
  let reach=1.-smoothstep(.28,.42,length(p.xz)*map.z);
  if (reach<=0. || map.w<=0.) { return 1.; }
  let uv=(p.xz-map.xy)*map.z+.5;
  let tr=textureSampleLevel(canopyMaps,repeatSampler,uv,0,0.).rgb;
  if (tr.r>.999 && tr.g>.56 && tr.b>.999) { return 1.; }
  let heights=textureSampleLevel(canopyMaps,repeatSampler,uv,1,0.).rgb;
  if (heights.z<.0001) { return 1.; }
  let forest=smoothstep(.44,.94,1.-tr.g);
  let h=p.y-frame.season.x-heights.x/heights.z;
  let top=max(1.,heights.y/heights.z);
  let under=(1.-smoothstep(.10,.62,h/top))*smoothstep(-8.,-3.,h);
  let contact=mix(tr.b,1.,smoothstep(.3,1.8,h));
  return mix(1.,(1.-.89*forest)*(.66+.34*tr.r)*contact,reach*under*map.w);
}
// Approximate the path to the sun through a unit crown. The transfer is
// independent of camera distance and applies to both sprays and atlas leaves.
fn crownLight(p:vec3f) -> vec2f {
  let r2=dot(p,p);
  let side=dot(p,frame.sun.xyz);
  let depth=max(0.,sqrt(max(0.,1.-r2+side*side))-side);
  let open=smoothstep(-.85,.86,p.y+.4*(r2-.55));
  return vec2f(exp2(-2.85*depth)*(.42+.58*open),open);
}
fn grassTint() -> vec3f {
  let summer=vec3f(.86,1.04,.95);
  let green=mix(summer,vec3f(1.02,1.26,.95),frame.season.y);
  return mix(green,vec3f(1.72,.87,.52),frame.season.z)*(1.-.16*frame.weather.y);
}
`;
