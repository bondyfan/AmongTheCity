// The same live uniforms drive the GLSL hooks and the native WebGPU passes.
// Never put textures, clocks or cyclic scene references in serializable userData.
export const indoorProfiles = new WeakMap();
export function indoorProfile(owner, profile, uniforms) {
  indoorProfiles.set(owner,{profile,uniforms});
  return owner;
}

// The eye meter updates these during rendering and clears attenuation afterwards.
export const roof = new Float32Array(4);
export const axis = new Float32Array(2);
export const shade = new Float32Array(3);
