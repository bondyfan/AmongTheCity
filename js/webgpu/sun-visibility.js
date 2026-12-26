// Leave the long range, grass and irradiance lookups at four PCF taps.
// Only nearby daylight receivers on large maps read blocker depth.
export const sunVisibility = /* wgsl */ `
@group(1) @binding(23) var blockers:sampler;
fn filterShadow(uv:vec2f,z:f32,d:f32) -> f32 {
  return .25*(textureSampleCompareLevel(depth,pcf,uv+vec2f(d,d),z)
    +textureSampleCompareLevel(depth,pcf,uv+vec2f(-d,d),z)
    +textureSampleCompareLevel(depth,pcf,uv+vec2f(d,-d),z)
    +textureSampleCompareLevel(depth,pcf,uv-vec2f(d,d),z));
}
fn shadowEdge(h:vec3f,visibility:f32) -> f32 {
  let edge=max(max(abs(h.x),abs(h.y)),abs(h.z));
  return mix(visibility,1.,smoothstep(.88,.995,edge));
}
fn shadowAt(p:vec3f,n:vec3f) -> f32 {
  let h=(frame.shadow*vec4f(p+n*.074,1.)).xyz;
  if (any(abs(h)>=vec3f(1.))) { return 1.; }
  let uv=h.xy*vec2f(.5,-.5)+.5;
  return shadowEdge(h,filterShadow(uv,h.z*.5+.5-.00014,.66/f32(textureDimensions(depth).x)));
}
fn gatherWeight(q:vec4f,f:vec2f) -> f32 {
  return mix(mix(q.w,q.z,f.x),mix(q.x,q.y,f.x),f.y);
}
fn surfaceShadow(p:vec3f,n:vec3f,distance:f32) -> f32 {
  let near=(1.-smoothstep(24.,52.,distance))*(1.-smoothstep(0.,.6,frame.ambient.w));
  if (near<=0.) { return shadowAt(p,n); }
  // Get metres/texel and depth/metre from the *rendered* orthographic
  // projection, including the narrower street map and skipped updates.
  let a=frame.shadow[0];
  let b=frame.shadow[1];
  let c=frame.shadow[2];
  let size=f32(textureDimensions(depth).x);
  let metres=2./(size*length(vec3f(a.x,b.x,c.x)));
  let zScale=.5*length(vec3f(a.z,b.z,c.z));
  let cosine=clamp(dot(n,frame.sun.xyz),0.,1.);
  let detail=size>=4096.;
  let lift=mix(.074,metres*(.72-.56*cosine*cosine),near);
  let h=(frame.shadow*vec4f(p+n*lift,1.)).xyz;
  if (any(abs(h)>=vec3f(.995))) { return 1.; }
  let uv=h.xy*vec2f(.5,-.5)+.5;
  let bias=max(.003,select(.45,.10,detail)*metres);
  let z=h.z*.5+.5-mix(.00014,zScale*bias,near);
  var radius=.55;
  var close=0.;
  var weight=0.;
  if (detail) {
    // Interpolate bounded penumbra widths, not depths. An empty texel
    // beside a thin post must not imply a blocker halfway to the sky.
    let depths=textureGather(depth,blockers,uv);
    let gap=(z-depths)/zScale;
    let f=fract(uv*size-.5);
    let soft=gatherWeight(smoothstep(vec4f(.12),vec4f(3.4),gap),f);
    radius=.51+.24*soft;
    // A shallow step spanning a texel must not turn into a black band.
    // Resolve the transition per depth sample before interpolation.
    close=1.-gatherWeight(smoothstep(vec4f(0.),vec4f(2.6*metres),gap),f);
    weight=.72*near*(1.-soft);
  }
  let filtered=filterShadow(uv,z,mix(.66,radius,near)/size);
  return shadowEdge(h,mix(filtered,close,weight));
}
`;
