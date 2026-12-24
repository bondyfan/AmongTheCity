import { smooth } from './ground-contact.js';

// Same coordinates at the wheel and in the material. R = broad settled
// snow, fine = small folds and G = flecks in the surface.
export function wheelBand(u,v,bank,fine,g) {
  const tag=(-v-.02)*25, kind=Math.floor(tag);
  const gauge=kind ? Math.min(.77,(tag-kind)*8*.61) : 0;
  const axis=Math.abs(u+.32*(bank-.5)+.07*(fine-.5));
  const width=kind ? .105+.018*kind : .245;
  const d=Math.abs(axis-gauge)+.14*(g-.5);
  return 1-smooth(width-.07,width+.094,d);
}

export function compressedSnow(u,v,bank,fine,g) {
  const band=wheelBand(u,v,bank,fine,g);
  const loose=.97, load=Math.min(.91,Math.max(.26,.64+.54*(fine-.5)+.73*(g-.5)));
  return loose - band*load;
}

export const TRACK_WEATHER = /* glsl */ `
  float wheelBand(vec2 uv, float bank, float fine, float g) {
    float tag=(-uv.y-.02)*25., kind=floor(tag);
    float gauge=kind>0. ? min(.77,fract(tag)*8.*.61) : 0.;
    float axis=abs(uv.x+.32*(bank-.5)+.07*(fine-.5));
    float width=kind>0. ? .105+.018*kind : .245;
    float d=abs(axis-gauge)+.14*(g-.5);
    return 1.-smoothstep(width-.07,width+.094,d);
  }
  float compressedSnow(float band,float fine,float g) {
    return atcLooseCover-band*clamp(.64+.54*(fine-.5)+.73*(g-.5),.26,.91);
  }`;
