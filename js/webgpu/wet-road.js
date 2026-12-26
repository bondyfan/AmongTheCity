// Same periodic field and catchment as basin() in puddles.js. Keep the
// broad depression when the camera is too low to resolve the small ripples.
export const wetRoad = /* wgsl */ `
fn basinUV(p:vec2f) -> vec2f {
  return vec2f(dot(p,vec2f(3.,4.))/320.,dot(p,vec2f(-4.,3.))/240.);
}
fn roadBasin(w:vec2f,dx:vec2f,dy:vec2f,pixel:f32,gutter:f32) -> f32 {
  let slice=i32(textureNumLayers(paving))-1;
  let bank=textureSampleGrad(paving,groundSampler,w/24.,slice,dx/24.,dy/24.).r;
  let broad=textureSampleGrad(paving,groundSampler,basinUV(w),slice,basinUV(dx),basinUV(dy)).r;
  var fine=.5;
  if (pixel<1.6) {
    let ripple=textureSampleGrad(paving,groundSampler,w.yx/8.,slice,dx.yx/8.,dy.yx/8.).r;
    fine=mix(ripple,.5,smoothstep(.15,1.6,pixel));
  }
  let level=.47*bank+.21*fine+.32*broad+.21*(frame.weather.y-1.)+.09*gutter;
  let edge=.068*smoothstep(.08,2.4,pixel);
  return smoothstep(.552-edge,.624+edge,level);
}
`;

export const wetSurface = /* wgsl */ `
    if (!blended && s.water>.01 && n.y>.55 && layer>=6 && distance<112.) {
      let pool=roadBasin(w,dx,dy,footprint,s.gutter);
      let wet=wetStone(w,layer,footprint,s.water,pool);
      let reach=(1.-smoothstep(42.,112.,distance))*smoothstep(.55,.93,n.y);
      film=rainFilm(wet.x,s,layer,item.more.z)*reach;
      n=normalize(mix(n,vec3f(0.,1.,0.),min(.96,film*1.14))+vec3f(wet.y,0.,wet.z)*reach);
      rough=mix(rough,.09,film);
      base*=1.-film*.23;
    }
`;
