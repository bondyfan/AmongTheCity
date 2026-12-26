import { panelMask } from '../fence-panel.js';

// One panel mask for the street, its shadow, and reflections in windows.
// As a strand gets smaller than a pixel, keep the heavier rails and posts.
export const fenceShader = /* wgsl */ `
${panelMask(true)}
struct PanelShadow {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
}
@vertex fn streetCaster(v:Vertex) -> PanelShadow {
  return PanelShadow(sunProject(frame.shadow*plantPosition(v,pose(v))),
      select(vec2f(0.),v.uv,v.position.w==7.));
}
@fragment fn streetShadow(v:PanelShadow) {
  let px=fwidth(v.uv);
  if (v.uv.y>.55 && fenceGap(v.uv,px)) { discard; }
}
`;
