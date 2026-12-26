// Only the side faces of a mapped fence carry a panel code. Preserve the
// original gates, collision segments, caps and posts, including on slopes.
export function fencePanel(f) {
  if (f.k !== 'fence' || f._rim) return null;
  const [x,z]=f.p[0];
  const seed=Math.imul(Math.round(x*4),73856093)^Math.imul(Math.round(z*4),19349663);
  const kind=f.panel ?? (f.se ? 'wire' : ['wire','bars','pickets','bars'][seed & 3]);
  return panels[kind] ?? panels.bars;
}

const panels={
  wire:    {band:0, color:0x547062, post:0x405549, half:.002},
  bars:    {band:1, color:0x505c5c, post:0x41494a, half:.012},
  pickets: {band:2, color:0x997857, post:0x5e564b, half:.014},
  boards:  {band:3, color:0x836953, post:0x635240, half:.024},
};

// Each band holds 16 m in a normalized UV. Restart on an 8 m boundary
// before a quad, never halfway across it. The largest quad is 400/60 m.
export function markPanel(sink,start,panel,ax,az,ux,uz,along,g0,g1,h,length) {
  const shift=Math.floor(along/8)*8;
  for (let j=start;j<sink.ln.length;j+=2) {
    const i=j/2*3;
    const run=(sink.pos[i]-ax)*ux+(sink.pos[i+2]-az)*uz;
    const floor=g0+(g1-g0)*(run-along)/length;
    sink.ln[j]=panel.band*.25+.00390625+Math.max(0,run-shift)/64;
    sink.ln[j+1]=sink.pos[i+1]>floor+h*.5 ? 1 : .6;
  }
}

// Keep the panel profile identical in both renderers, including the fading
// of wires narrower than a pixel. Derivatives are taken before branching.
export function panelMask(wgsl) {
  const scalar=wgsl ? 'let' : 'float';
  const pair=wgsl ? 'vec2f' : 'vec2';
  return `
${wgsl ? 'fn fenceGap(uv:vec2f, px:vec2f) -> bool' : 'bool fenceGap(vec2 uv, vec2 px)'} {
  ${scalar} style=floor(uv.x*4.);
  ${scalar} run=fract(uv.x*4.)*16.-.25;
  ${scalar} y=(uv.y-.6)*2.5;
  ${scalar} width=px.x*64.;
  if (style>2.5 || y<.128 || y>.982) { return false; }
  ${scalar} rail=abs(abs(y-.55)-.315);
  if (style<.5) {
    ${wgsl ? 'let' : pair} diamonds=abs(fract(${pair}(run*10.+y*15.,run*10.-y*15.)+.5)-.5);
    ${scalar} span=10.*width+37.5*px.y;
    return rail>.006 && min(diamonds.x,diamonds.y)>.032*(1.-smoothstep(.19,.62,span));
  }
  if (style<1.5) {
    return rail>.012 && abs(fract(run*8.+.5)-.5)>.074*(1.-smoothstep(.052,.19,width));
  }
  ${scalar} edge=abs(fract(run*6.)-.5);
  ${scalar} bevel=max(0.,edge-.18)*.1;
  return rail>.021 && (edge>.32 || y>.97-bevel);
}`;
}
