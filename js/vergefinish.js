// The same two UV components used for tyre tracks on a road are free on
// the kerb beside it. Stay inside [0,1] so streamed chunks keep 16-bit UVs.
// U measures distance along the way, wrapped only BETWEEN quads. V runs
// from the foot to the top of the stone, then across the verge in metres.
export function vergeUV(uv, start, end, v0, v1, flipU, flipV) {
  if (!uv) return;
  const i = uv.length - 12;
  const offset = Math.floor(start / 128) * 128;
  const a = (start - offset) / 256, b = (end - offset) / 256;
  const left = flipU ? b : a, right = flipU ? a : b;
  const bottom = flipV ? v1 : v0, top = flipV ? v0 : v1;
  uv[i] = uv[i+6] = uv[i+10] = left;
  uv[i+2] = uv[i+4] = uv[i+8] = right;
  uv[i+1] = uv[i+3] = uv[i+7] = bottom;
  uv[i+5] = uv[i+9] = uv[i+11] = top;
}

export const VERGE_FINISH = /* glsl */ `
  // A metre per block, shared by the cap and the vertical face. Filter
  // both the mortar line and the worn lip at grazing viewing angles.
  if (layer == 7. && vUv.y > .05 && vUv.y < .45) {
    float run = vUv.x * 256.;
    float footprint = max(.004, fwidth(run));
    float seam = abs(fract(run+.5)-.5);
    float joint = (1.-smoothstep(.002,.012+footprint*.6,seam))
                * min(1.,.017/footprint);
    float cap = smoothstep(.18,.2,vUv.y);
    float lip = 1.-smoothstep(.005,.028+fwidth(vUv.y),abs(vUv.y-.2));
    float block = atcHash(vec2(floor(run),7.));
    float splash = 1.-smoothstep(.11,.2,vUv.y);
    tone *= (.78 + .29*block) * (1.-.68*joint) * (1.+.21*lip*cap-.42*splash);
  }
  if ((layer == 0. || layer == 12.) && vUv.y >= .49) {
    // Grit gathers where the mower or brush cannot reach.
    float across = (vUv.y-.5)*16.;
    float grit = texture2D(uBanks, vWorldXZ*.31).g;
    float soil = 1.-smoothstep(.0,.14+.32*grit,across);
    tone *= mix(vec3(1.),layer==0. ? vec3(1.34,.69,.78) : vec3(.54,.51,.46),soil);
  }
`;
