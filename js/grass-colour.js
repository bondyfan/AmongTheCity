// The same seasonal response for the blades, their bed and green pixels
// of the ortho imagery. Climate already suppresses seasons in the tropics.
export const GRASS_SEASON = /* glsl */ `
  vec3 grassSeason(vec4 weather) {
    vec3 summer = vec3(.86,1.04,.95);
    vec3 spring = vec3(1.02,1.26,.95);
    vec3 autumn = vec3(1.72,.87,.52);
    return mix(mix(summer,spring,weather.w),autumn,weather.z);
  }
  float greenCover(vec3 photo) {
    return smoothstep(.05,.21,(photo.g-max(photo.r,photo.b)) /
      max(.025,dot(photo,vec3(.2126,.7152,.0722))));
  }
`;

// Reuse the weather noise with mip filtering. The coarse colour is still
// legible at a very shallow angle, where the 6 m grass tile averages out.
// Both periods divide the world's 4800 m texture wrap.
export const GRASS_GROUND = GRASS_SEASON + /* glsl */ `
  vec3 grassBed(vec3 base, vec2 p) {
    vec2 tuft = texture2D(uBanks,p/48.).rg;
    vec2 patchTone = texture2D(uBanks,p/240.).rg;
    float dry = clamp(.31 + 1.26*(patchTone.r-.5) + .89*(tuft.r-.5) + .42*(patchTone.g-.5),0.,1.);
    float light = .90 + .57*(tuft.g-.5) + .49*(patchTone.g-.5) + .64*(tuft.r-.5);
    vec3 root = mix(vec3(.073,.135,.021),vec3(.225,.216,.054),dry);
    float value = dot(base,vec3(.2126,.7152,.0722));
    return mix(base*.63,root*clamp(.65+value*1.35,.67,1.35),.78)*light;
  }
`;
