// One local-space pattern for both renderers. Columns of the small data
// matrix are forward and reverse deposits (FL/FR/RL/RR), axle positions,
// vertical scale and seed, then wheel radius, wheel load, wetness and bike.
// The frame and forks use their model coordinates. A tyre uses its own
// rotating frame, so the tread takes the clods around with it.
function surface(gpu) {
  const f = gpu ? 'let' : 'float', v = gpu ? 'let' : 'vec2';
  const xy = gpu ? 'vec2f' : 'vec2', rgb = gpu ? 'vec3f' : 'vec3';
  const rgba = gpu ? 'vec4f' : 'vec4', noise = gpu ? 'noise' : 'carVn';
  return `
  ${gpu ? 'fn mudSurface(p:vec3f, m:mat4x4f) -> vec4f' : 'uniform mat4 uMud; vec4 mudSurface(vec3 p, mat4 m)'} {
    ${f} bike = m[3].w;
    ${f} seed = m[2].w;
    ${v} st = ${xy}(p.z + p.x*.81, p.y + p.x*.27) + ${xy}(seed,-seed);
    ${f} clump = ${noise}(st*9.);
    ${f} grain = ${noise}(st*64.);
    ${gpu ? 'var load:f32' : 'float load'};
    if (m[3].x > 0.) {
      ${f} tread = smoothstep(.5,.91,length(p.yz)/m[3].x);
      load = m[3].y * (.34+.73*tread);
    } else {
      ${f} side = smoothstep(-.35,.35,p.x);
      ${v} roll = mix(m[0].xz,m[0].yw,side);
      ${v} back = mix(m[1].xz,m[1].yw,side);
      ${v} dz = (p.z - m[2].xy) / m[2].z;
      // Short lip ahead of each arch and a longer fan behind it.
      ${v} reach = ${xy}(3.17,2.32) * (1.-.44*bike);
      ${v} lip = ${xy}(.57);
      ${v} ahead = smoothstep(-lip,-lip*.32,dz)*(1.-smoothstep(reach*.23,reach,dz));
      ${v} behind = smoothstep(-lip,-lip*.32,-dz)*(1.-smoothstep(reach.yx*.23,reach.yx,-dz));
      ${f} spray = dot(roll,ahead) + dot(back,behind);
      ${f} tail = smoothstep(-.38,.22,dz.y);
      ${f} rise = max(tail,smoothstep(-.3,.55,-dz.x));
      ${f} height = p.y/m[2].z + .34*(.5-clump) + .17*(.5-grain);
      ${f} top = .64 + .43*min(1.,spray) + .32*rise + bike*(.18+.32*tail);
      load = min(1.,spray*(1.+.19*tail))*(1.-smoothstep(.19+.25*bike*tail,top,height));
    }
    ${f} flecks = smoothstep(.6,.81,grain+.25*(clump-.5));
    ${f} crust = smoothstep(.41,.84,load+.5*(clump-.5)+.31*(grain-.5));
    ${f} mask = min(.96,load*(.23+.72*flecks)+crust*.74);
    ${gpu ? 'let' : 'vec3'} soil = mix(${rgb}(.235,.129,.058),${rgb}(.092,.042,.016),m[3].z);
    return ${rgba}(soil*(.52+.58*clump+.37*grain),mask);
  }`;
}

export const mudGLSL = surface(false);
export const mudWGSL = surface(true);
