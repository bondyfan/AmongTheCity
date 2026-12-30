// sunDir stays on the sun when the shadow light switches to the moon.
// Keep low sun (below 7 degrees) untouched. Winter noon can still be
// clear even when the snow contributes to climate.wet.
function smooth(t) {
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}

export function clearDaylight(sky,climate) {
  const sun=smooth((sky.sunDir.y-.12)/.26);
  const weather=Math.max(climate.fog,climate.rain,climate.flakes,climate.cloud);
  return sun*(1-smooth(weather/.75));
}

// Only thin air takes the less saturated tint. Keep the sky, reflections
// and opaque end of the fog ramp on the dome's actual horizon colour.
export function packAir(data,offset,sky,climate,horizon) {
  const clear=clearDaylight(sky,climate);
  const {r,g,b}=horizon;
  const grey=.2126*r+.7152*g+.0722*b;
  const scale=1-.6*clear, fill=.4*clear*grey;
  data[offset]=r*scale+fill;
  data[offset+1]=g*scale+fill;
  data[offset+2]=b*scale+fill;
  // In an open view the distant terrain extends fogVis by kilometres.
  // Retain full aerial perspective at the nearer streamed ring.
  const extent=Math.max(236,Math.min(sky.edgeFar,sky.fogVis));
  data[offset+3]=236+(extent-236)*clear;
}

export const atmosphere = /* wgsl */ `
fn fogAmount(distance:f32) -> f32 {
  let mist=frame.ground.w*mix(.17,.18,frame.ambient.w)*smoothstep(12.,182.,distance);
  let air=(1.-frame.ambient.w)*(1.-frame.ground.w)*.16*smoothstep(23.,frame.air.w,distance);
  return max(mist+air,smoothstep(frame.haze.w,frame.zenith.w,distance));
}
fn throughAir(rgb:vec3f,distance:f32,enabled:f32) -> vec3f {
  let fog=fogAmount(distance);
  let tint=mix(frame.air.rgb,frame.haze.rgb,min(1.,fog/.16));
  return mix(rgb,tint,fog*enabled);
}
`;

// A progressively thinner path above the local terrain. The outer wall
// still hides streaming, but the sunward haze meets the luminous sky.
export const aerialPerspective = /* wgsl */ `
fn lowSun(ray:vec3f) -> vec3f {
  let sun=saturate(dot(ray,frame.solar.xyz));
  let dusk=smoothstep(-.04,.02,frame.solar.y)*(1.-smoothstep(.045,.34,frame.solar.y));
  return frame.sunlight.rgb*vec3f(1.,.88,.61)*dusk*(.084*pow(sun,5.)+.173*pow(sun,30.)+.284*pow(sun,210.));
}
fn airPerspective(rgb:vec3f,p:vec3f,dist:f32,enabled:f32) -> vec3f {
  let ray=p/max(.001,dist);
  let height=max(0.,frame.aerial.z+p.y*.5);
  let layer=exp(-height/320.);
  let day=1.-frame.ambient.w;
  let wall=smoothstep(frame.haze.w,frame.zenith.w,dist);
  let far=min(1.,dist/max(1.,frame.zenith.w));
  let haze=1.-exp(-pow(far*1.14,2.72));
  let coast=1.-.48*smoothstep(25.,650.,frame.eye.y+p.y);
  let km=max(0.,dist*.001-.42);
  let marine=select(0.,.43*(1.-exp(-.041*km*km))*coast,frame.aerial.w>0.);
  let mist=frame.ground.w*.18*smoothstep(12.,182.,dist);
  let air=day*(haze*(.32+.68*layer)+marine+.048*layer*smoothstep(45.,530.,dist));
  let scatter=max(wall,saturate(mist+air));
  // Keep the humid layer luminous at the horizon, but let distant
  // forest and the outer reef retain their colour through the lower air.
  let tropics=islandDay();
  let sky=mix(frame.air.rgb,islandHorizon(),smoothstep(.04,.56,scatter));
  let weight=mix(scatter,max(wall,scatter*(.59+.41*wall)),tropics);
  let glow=lowSun(ray)+vec3f(.51,.16,.065)*pow(saturate(dot(ray,frame.solar.xyz)),6.)*frame.solar.w;
  return mix(rgb,sky+glow,weight*enabled);
}
`;
