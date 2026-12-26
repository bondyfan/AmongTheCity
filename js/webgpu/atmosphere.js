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
