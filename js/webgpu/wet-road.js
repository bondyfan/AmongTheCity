// Same periodic field and catchment as basin() in puddles.js. Keep the
// broad depression when the camera is too low to resolve the small ripples.
export const wetRoad = /* wgsl */ `
// Four linearly filtered taps reconstruct the sixteen cubic coefficients.
// Texel centres coincide with the original survey points in rain-shore.js.
fn shoreDepth(grid:vec2f) -> f32 {
  let cell=floor(grid);
  let f=fract(grid);
  let g=1.-f;
  let a=g*g*g/6.;
  let b=(4.-6.*f*f+3.*f*f*f)/6.;
  let c=(4.-6.*g*g+3.*g*g*g)/6.;
  let d=f*f*f/6.;
  let size=vec2f(textureDimensions(albedo));
  let lo=(cell-.5+b/(a+b))/size;
  let hi=(cell+1.5+d/(c+d))/size;
  let t=c+d;
  let top=mix(textureSampleLevel(albedo,texSampler,lo,0.).r,
              textureSampleLevel(albedo,texSampler,vec2f(hi.x,lo.y),0.).r,t.x);
  let bottom=mix(textureSampleLevel(albedo,texSampler,vec2f(lo.x,hi.y),0.).r,
                 textureSampleLevel(albedo,texSampler,hi,0.).r,t.x);
  return .38*mix(top,bottom,t.y)-.08;
}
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

// Transmit the actual road, paint and vegetation through the shallows.
// The colour blend is paired with a signed reflection mask in renderer.js.
export const RAIN_POOL = 48;
export const poolSurface = /* wgsl */ `
  if (kind==${RAIN_POOL}.) {
    let reach=1.-smoothstep(68.,95.,distance);
    // Let the sheet meet the bed below the translucent margin. Cutting
    // depth at an opacity threshold casts a thin dark line in contact AO.
    if (reach<=0. || v.uv.y<item.surface.x-.006) { discard; }
    let depth=shoreDepth(v.params.yz)-item.surface.x;
    let turf=v.uv.x;
    let silt=noise(w*.85);
    let rim=noise(w*3.25);
    let detail=1.-smoothstep(.028,.15,footprint);
    let sand=(rim-.5)*.006+(noise(w*12.)-.5)*.003*detail;
    let waterDepth=depth+(.005*(silt-.5)+sand)*(.86+.6*turf)*smoothstep(0.,.013,depth);
    let feather=.019+.011*turf+min(.026,pixel.y*1.35);
    let shore=smoothstep(.001,.001+feather,waterDepth);
    let body=smoothstep(.012,.148,depth);
    let fres=pow(1.-clamp(eye.y,0.,1.),3.);
    let path=max(0.,waterDepth)/(.29+.71*clamp(eye.y,0.,1.));
    let absorb=1.-exp(-path*(9.+turf*4.5));
    alpha=shore*reach*mix(.24+.54*fres,.97,absorb);
    let t=frame.ground.z;
    let bend=6.2831853*dot(w,vec2f(.375,.25))+t*1.6+2.7*silt;
    var ripple=vec2f(.009,-.006)*sin(bend)+vec2f(.005,.007)*sin(bend*1.7+rim);
    if (footprint<.072 && frame.ground.w>0.) {
      // Distribute impacts at two scales and angles. The second radial
      // slope must rotate back to world space along with the highlights.
      let axes=mat2x2f(.8,.6,-.6,.8);
      let a=ring(w*1.19,t,footprint*1.19);
      let b=transpose(axes)*ring(axes*w*.78+2.8,t*.83,footprint*.78);
      let wave=(a+.69*b)*(.56+.55*rim)*smoothstep(.003,.032,depth);
      ripple+=wave*frame.ground.w*.115;
      let highlight=clamp(dot(wave,vec2f(.72,-.69)),0.,1.);
      emitted+=frame.haze.rgb*frame.ground.w*(.155*highlight+.21*highlight*highlight);
    }
    n=normalize(vec3f(ripple.x,1.,ripple.y));
    let bank=mix(vec3f(.041,.045,.049),vec3f(.067,.062,.032),turf);
    let centre=mix(vec3f(.037,.047,.052),vec3f(.044,.056,.032),turf);
    base=mix(bank*(.45+.65*silt+.43*rim),centre*(.69+.55*silt+.12*rim),body);
    emitted+=frame.haze.rgb*(.028+.045*body+.035*fres)*(.67+.48*silt);
    rough=mix(.25,.088,smoothstep(.004,.064,depth));
    film=alpha;
  }
`;
