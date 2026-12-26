// Both backends read the same linear RGBA height, grit and downhill vector.
// Keep the equations together. Only the bindings, types and texture access
// differ. The caller supplies derivatives taken before material branches.
function relief(gpu) {
  const f = gpu ? 'let' : 'float', v = gpu ? 'let' : 'vec2';
  const rgb = gpu ? 'let' : 'vec3', tex = gpu ? 'let' : 'vec4';
  const vec2 = gpu ? 'vec2f' : 'vec2', vec3 = gpu ? 'vec3f' : 'vec3';
  const mat = gpu ? 'mat2x2f' : 'mat2', m = gpu ? 'let' : 'mat2';
  const read = transform => gpu
    ? `textureSampleGrad(paving,groundSampler,${transform}*p,i32(textureNumLayers(paving))-1,${transform}*dx,${transform}*dy)`
    : `textureGrad(uBanks,${transform}*p,${transform}*dx,${transform}*dy)`;
  return `
    // Rounded dunes blown across the land. The two axes span different
    // distances and both close on the 4800 m origin wrap. This fourth
    // projection breaks the shared 24 m repeat of the contact samples.
    ${m} wind = ${mat}(41.,-93.,31.,123.)*(1./4800.);
    ${tex} dune = ${read('wind')};
    ${f} ridge = .48*dune.r+.32*bank.r+.20*ripple.r;
    ${f} hollow = 1.-smoothstep(.20,.52,ridge+.12*(dust.r-.5));
    ${f} zero = 128./255.;
    // Sample the height and both slopes together. The nonparallel warp
    // stretches deposits over sheltered ground and breaks up repetitions.
    ${f} footprint = max(length(dx),length(dy));
    ${m} sweep = ${mat}(168.,-217.,108.,336.)*(1./4800.);
    ${v} uvSnow = sweep*p+${vec2}(.052*(dune.r-.5),.016*(bank.r-.5));
    ${tex} driftSnow = ${gpu
      ? 'textureSampleGrad(normals,groundSampler,uvSnow,i32(textureNumLayers(normals))-2,sweep*dx,sweep*dy)'
      : 'textureGrad(slopes,vec3(uvSnow,float(textureSize(slopes,0).z-1)),sweep*dx,sweep*dy)'};
    ${f} pocket = (.34+.66*smoothstep(.22,.74,.54*bank.r+.46*dune.r))
      *(1.-smoothstep(.07,.48,footprint));
    ${m} axes = ${mat}(.84,-.5425,.54,.84);
    ${v} lee = ((dune.ba-zero)*wind)*5.5+((driftSnow.gb-zero)*axes)*pocket;
    ${m} turn = ${mat}(.6,.8,-.8,.6);
    ${v} loose = lee+.155*(bank.ba-zero)+.11*(ripple.ab-zero)+.087*((dust.ba-zero)*turn);
    ${f} grain = .067*(dust.r-.5)+.058*(ripple.g-.5)+.064*(dust.g-.5);
    ${f} breeze = .36*pocket*(driftSnow.r-zero);
    ${rgb} ice = ${vec3}(.79,.845,.904)*(.91+.106*ridge+grain+breeze)
      *(1.-${vec3}(.16,.12,.079)*hollow);
    ${gpu?'var':'SnowRelief'} layerSnow = SnowRelief(ice,loose,coverage,soil);
    if (lot.b>.001) {
      // Direction is constant over a parcel. Filter across the rows, not
      // along them. A grazing view down a furrow can still resolve it.
      ${v} bearing = round(lot.rg*255.)-128.;
      ${v} across = bearing/120.;
      ${f} width = abs(dot(dx,across))+abs(dot(dy,across));
      ${f} resolved = 1.-smoothstep(.052,.185,width);
      ${f} pitch = dot(p,bearing)/48.;
      ${f} bend = .58*(dune.r-.5)+.38*(bank.r-.5)+.19*(ripple.r-.5)+.11*(dust.r-.5);
      ${f} phase = 6.2831853*(fract(pitch)+bend);
      ${f} crest = cos(phase)*resolved;
      ${f} fill = smoothstep(.20,.85,depth);
      ${f} wash = smoothstep(.20,.68,.37*dune.r+.36*bank.r+.27*ripple.r+breeze);
      // A few centimetres of relief remain after the hollows fill in.
      // Tilt the diffuse normal so moving sunlight and headlights rake it.
      ${f} amplitude = mix(.36,.195,fill)*(1.-.91*wash)*(.50+.98*dust.r);
      ${f} strength = lot.b*resolved*amplitude;
      layerSnow.slope += across*(sin(phase)*strength);
      ${f} shade = (.5-.5*cos(phase))*strength;
      layerSnow.powder *= 1.-${vec3}(.58,.47,.32)*shade;
      // Dust settles in lee pockets first. As the pack deepens the last
      // bits of dark soil disappear. At either endpoint retain the exact
      // underlying surface and contact cover respectively.
      ${f} clods = .58*(bank.r-.5)+.61*(ripple.r-.5)+.51*(dust.r-.5)+.12*(dust.g-.5);
      ${f} deposit = clods+.43*(dune.r-.5)-.16*crest;
      ${f} broad = 1.-smoothstep(.04,.40,footprint);
      ${f} patchy = smoothstep(.16,.72,depth+deposit*(.36+.64*broad));
      ${f} broken = smoothstep(.0,.28,depth)*(1.-smoothstep(.68,.995,depth));
      layerSnow.cover = mix(coverage,patchy,lot.b*broken);
      ${rgb} clay = ${vec3}(.118,.074,.041)*max(.28,.92+.31*crest+clods+.38*(dust.g-.5));
      layerSnow.soil = mix(soil,clay,lot.b*smoothstep(.0,.24,depth));
      if (quality>1.5 && footprint<.032) {
        // Filtered wind crust. A texel is about 3 mm, so no isolated
        // sparkling pixels at a distance or when the car is moving.
        ${m} crust = ${mat}(5211.,3157.,-3157.,5211.)*(1./4800.);
        ${tex} flakes = ${read('crust')};
        ${f} fine = lot.b*(1.-smoothstep(.005,.032,footprint));
        layerSnow.slope += ((flakes.ba-zero)*crust)*(.112*fine);
        layerSnow.powder *= 1.+fine*(.103*(flakes.r-.5)+.087*(flakes.g-.5));
      }
    }
    return layerSnow;
  }`;
}

export const reliefGL = /* glsl */ `
  uniform vec3 uSnowPatch;
  uniform sampler2D uSnowLots;
  struct SnowRelief { vec3 powder; vec2 slope; float cover; vec3 soil; };
  SnowRelief snowRelief(sampler2DArray slopes,vec2 p,vec2 dx,vec2 dy,vec4 bank,vec4 ripple,vec4 dust,
    float depth,float coverage,vec3 soil,vec3 lot,float quality) {
    ${relief(false)}
`;

export const reliefGPU = /* wgsl */ `
  struct SnowRelief { powder:vec3f, slope:vec2f, cover:f32, soil:vec3f }
  fn snowRelief(p:vec2f,dx:vec2f,dy:vec2f,bank:vec4f,ripple:vec4f,dust:vec4f,
    depth:f32,coverage:f32,soil:vec3f,lot:vec3f,quality:f32) -> SnowRelief {
    ${relief(true)}
`;

export function looseSnowGL(ortho) {
  const p = ortho ? 'vGroundXZ' : 'vWorldXZ';
  const cover = ortho ? 'blanket' : 'snowK';
  const slopes = ortho ? 'uDetailNrm' : 'uNormalArr';
  const land = ortho ? 'true' : 'materialId < 5.5 || onTrack';
  const arable = ortho ? 'snowUp>.93' : 'up>.93 && (materialId==0. || materialId==3.)';
  return `
    vec2 snowDx=dFdx(${p}), snowDy=dFdy(${p});
    if (uGroundDetail>.5 && (${land})) {
      vec3 lot=vec3(0.);
      if (uSnowPatch.z>.5 && ${arable}) {
        vec2 ray=(vViewPosition*mat3(viewMatrix)).xz;
        vec2 at=(cameraPosition.xz-uSnowPatch.xy)-ray;
        if (max(abs(at.x),abs(at.y))<127. && dot(ray,ray)<3136.) {
          lot=textureLod(uSnowLots,at/256.+.5,0.).rgb;
          lot.b*=1.-smoothstep(33.,56.,length(ray));
        }
      }
      SnowRelief packSnow=snowRelief(${slopes},${p},snowDx,snowDy,bank,ripple,snowDust,
        uWeather.x,${cover},diffuseColor.rgb,lot,uSnowPatch.z);
      powder=packSnow.powder;
      snowSlope=packSnow.slope;
      diffuseColor.rgb=packSnow.soil;
      ${cover}=packSnow.cover;
    }`;
}
