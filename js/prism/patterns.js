import { vortex } from './skies.js';

// Local images live on the geometry. Only the sky uses a direction as its UV.
// Keep the undeformed coordinates so the pattern stretches with the mesh.
const clock = `
uniform float prismTime, prismPower, prismTier;
uniform vec3 prismPole;
uniform vec3 prismOrigin;
`;
const both = clock + `
varying vec4 vPrism;
`;

const movement = `
{
  // Use the actual view-space vertex, including skinning, packing, wind and
  // instance transforms. The fixed origin keeps the fragment coordinates small.
  vec3 p = cameraPosition - prismOrigin + (vec4(mvPosition.xyz,0.) * viewMatrix).xyz;
  float d = length(mvPosition.xyz);
  vPrism = vec4(p,d);
  #ifdef PRISM_MOBILE
    vPrism.xyz = position;
  #endif
  #ifdef PRISM_TREE
    vPrism.xyz = tRel;
  #endif
  if (d < 175.) {
    float a = prismTime * .46;
    float swell = sin(dot(p.xz,vec2(.21,.125))+a);
    float drift = cos(dot(p.xz,vec2(.103,-.187))-a*.83);
    float h = clamp(p.y,0.,26.);
    // The same long wave lifts the kerb, road paint, feet and wall base.
    vec3 bend = vec3(0., .105*swell+.068*drift, 0.);
    #ifdef PRISM_TREE
      float k = max(tRel.y,0.);
      float open = sin(.71*k + drift*1.9 + a);
      bend.xz += .105*k*vec2(open,cos(.53*k+swell+a)) + tRel.xz*.19*open;
      bend.y += k*(.135*swell+.08*open);
    #elif defined(PRISM_MOBILE)
      bend.xz += vec2(swell,drift)*.046;
      bend.y += .035*sin(4.*p.y+2.*swell+a);
    #else
      float level = h * smoothstep(.1,2.4,h);
      bend.xz += level * vec2(.107*sin(.29*h+drift*1.5+a), .085*cos(.32*h+swell*1.8-a));
      bend.y += level * (.109*swell + .083*drift);
    #endif
    if(prismTier>1.5) {
      float kP = prismTier>2.5 ? .66 : 1.;
      vec2 relP = p.xz - (cameraPosition-prismOrigin).xz;
      float waveP = sin(.4*length(relP)-a*2.3);
      bend *= 1.+kP*.64;
      bend.xz += vec2(-relP.y,relP.x)*(.0048*h*kP*sin(a+.18*h));
      bend.y += kP*(.28+min(h,10.)*.19)*waveP;
    }
    vec3 shift = mat3(viewMatrix)*bend * prismPower * (1.-smoothstep(68.,175.,d));
    mvPosition.xyz += shift;
    gl_Position += projectionMatrix * vec4(shift,0.);
  }
}
`;

const flow = `
vec2 prismCurrent(vec2 q,float a) {
  vec2 river = sin(q.yx*vec2(.86,.64)+a+1.3*sin(q*vec2(.37,.45)-a*.74));
  return .34*river + .108*sin(2.07*q.yx+river*1.6-a);
}
float prismBand(float x,float width,float px) {
  return 1.-smoothstep(width,width+max(.001,px),abs(x));
}
`;

// Liquid strata for asphalt. A shallow parallax offset separates the pools
// from their outline. The gradient of the folds drives a moving specular rim.
const strata = `
vec3 prismStrata(vec3 base,vec2 q,vec3 eye,float a,float lawn) {
  vec2 tide = prismCurrent(q*.78,a);
  vec2 u = q + 1.48*tide;
  float height = sin(dot(u,vec2(.73,.65))+a) + .64*cos(dot(u,vec2(.85,-.97))-a);
  vec2 slip = eye.xz / (abs(eye.y)+.38*length(eye)+.001);
  u += slip * (height*.083*prismPower);
  vec2 curl = sin(u*vec2(1.69,1.22) + sin(u.yx*1.65-a) + a*.68);
  float field = height + .51*curl.x + .46*curl.y + .14*sin(3.21*u.x+curl.y*2.+a);
  float phase = 7.5*field - a*1.8;
  float aa = max(.002,fwidth(phase));
  float sharp = 1.-smoothstep(.38,2.4,aa);
  float wave = sin(phase);
  float edge = prismBand(wave,.055,aa*.61)*sharp;
  float glint = prismBand(cos(phase+.54),.025,aa*.77)*sharp;
  vec2 grad = vec2(dFdx(field),dFdy(field))/max(.002,length(fwidth(q)));
  vec3 normalP = normalize(vec3(grad*(.54+.32*sharp*wave),1.));
  float lightP = clamp(dot(normalP,vec3(-.43,.57,.70)),0.,1.);
  float pearl = .5+.5*sin(height*1.7+tide.y*3.+a);
  vec3 ink = mix(vec3(.096,.018,.193),vec3(.008,.127,.195),pearl);
  vec3 sheen = mix(vec3(.84,.113,.4),vec3(.06,.68,.79),pearl);
  vec3 seam = mix(vec3(1.,.51,.19),vec3(.34,1.,.91),.5+.5*curl.y);
  ink = mix(ink,vec3(.009,.17,.126),lawn*.72);
  sheen = mix(sheen,vec3(.33,.68,.15),lawn*(.55+.36*curl.x));
  float lift = .5+.5*sin(2.6*field+a);
  vec3 liquid = ink*(.24+.55*lift)+sheen*(.045+.32*lift*lightP+.078*wave*sharp);
  liquid += (.33*edge+.09*glint+.42*pow(lightP,14.))*seam;
  return base*(.38+.23*lawn+.17*tide.x) + liquid*(1.-.37*lawn);
}
`;

// Two offset grids give a nearest hexagon, without a Voronoi search.
// Rings, facets and the slope of the moving relief are resolved in metres.
const mineral = `
vec3 prismMineral(vec3 base,vec2 q,float a,float tile) {
  vec2 tide = prismCurrent(q,a);
  vec2 w = q*(.79+.27*tile) + tide;
  vec2 grid = vec2(1.,1.73205);
  vec2 h1 = mod(w+grid*.5,grid)-grid*.5;
  vec2 h2 = mod(w,grid)-grid*.5;
  vec2 cell = dot(h1,h1)<dot(h2,h2) ? h1 : h2;
  vec2 id = w-cell;
  float breath = dot(id,vec2(.84,-1.02)) + a*1.6 + tide.y*1.7;
  vec2 f = abs(cell);
  float edge = 2.*max(f.x,dot(f,vec2(.5,.866025)));
  float r = length(cell)*1.9;
  vec2 unit = cell/max(.0001,length(cell));
  float tri = unit.x*(4.*unit.x*unit.x-3.);
  float petals = tri*tri;
  float u = mix(edge,r,.47+.38*sin(breath)) - (.055+.11*tile)*petals*r*(1.-edge);
  float px = max(.002,length(fwidth(w)));
  float rings = 15.*u - 2.3*sin(breath) + .55*petals;
  float fine = 1.-smoothstep(.028,.16,px);
  float cut = prismBand(1.-edge,.018,px*2.7);
  float wave = sin(rings);
  float rib = prismBand(wave,.055,px*16.);
  float dome = (1.-smoothstep(.36,1.04,u))*(.55+.45*sin(breath));
  float relief = dome + .105*wave*fine + .16*petals*(1.-u)*r - cut*.18;
  // Tangent-plane slope casts a moving bevel highlight across each cell.
  vec2 slope = vec2(dFdx(relief),dFdy(relief)) / (px+.008);
  float bevel = dot(normalize(vec3(slope,3.8)),vec3(-.48,.65,.59));
  float tone = .5+.5*cos(.92*breath + 2.4*u + tide.x*3.);
  vec3 deep = mix(vec3(.045,.018,.165),vec3(.014,.118,.185),tone);
  vec3 opal = mix(vec3(.63,.097,.46),vec3(.04,.71,.64),tone);
  opal = mix(opal,vec3(.59,.33,1.),tile*(1.-tone)*.65);
  vec3 seam = mix(vec3(1.,.51,.19),vec3(.28,1.,.96),tone);
  float lum = dot(base,vec3(.22,.62,.16));
  vec3 stone = mix(deep,opal,clamp(.24+.63*relief+.27*bevel,0.,1.));
  stone *= (.31+1.19*lum) * (.67+.63*bevel);
  stone += fine * (seam*(.35*cut+.17*rib+.35*pow(max(0.,bevel),12.)) + opal*.19*wave);
  return base*(.48+.22*tide.y+.12*wave*fine) + max(stone,0.);
}
`;

const facade = `
vec3 prismGlass(vec3 base,vec2 q,float a) {
  vec2 tide = prismCurrent(q*.78,a);
  vec2 uv = (q + tide*.86) * vec2(.46,.35);
  float px = max(.003,length(fwidth(uv)));
  vec2 v = fract(uv)-.5;
  float petal = sin(6.283*uv.x)*sin(6.283*uv.y);
  float arc = length(vec2(v.x,v.y*.86)) + .074*cos(12.56*v.y)*sin(a+tide.y);
  float flute = cos(arc*23. + 2.1*petal + a*1.35);
  float tracery = prismBand(flute,.06,px*19.) + prismBand(abs(petal)-.78,.028,px*6.);
  float hue = .5+.5*sin(dot(q,vec2(1.09,.73))+a+2.6*tide.x+flute*.51);
  float k = 1.-smoothstep(.02,.115,px);
  vec3 glass = mix(vec3(.22,.032,.47),vec3(.037,.5,.61),hue);
  vec3 gold = mix(vec3(1.,.48,.16),vec3(1.,.69,.67),hue);
  return base*(.59+.22*flute*k+glass*1.18) + glass*(.105+.11*petal)
       + gold*k*(.136*tracery+.035*(1.+flute));
}
`;

const living = `
vec3 prismLiving(vec3 base,vec3 p,float a) {
  #ifdef PRISM_TREE
    p *= vec3(1.33,1.94,1.33);
  #else
    p *= vec3(4.,7.,4.);
  #endif
  vec3 m = sin(p + 1.45*sin(p.zxy*.82-a) + a);
  float field = dot(m,cos(p.yzx*.65+a));
  float band = sin(field*5.+a);
  float px = fwidth(field)*5.;
  float vein = prismBand(band,.045,.05+px)*(1.-smoothstep(.32,1.8,px));
  float blend = .5+.5*sin(field*1.65+m.y+a);
  #ifdef PRISM_TREE
    vec3 pigment = mix(vec3(.045,.56,.42),vec3(.57,.043,.41),blend);
    return base*(.48+pigment*2.4)+pigment*(.185+.08*m.y) + vec3(.82,.62,.21)*vein*.29;
  #else
    vec3 pigment = mix(vec3(.18,.85,.85),vec3(.92,.17,.48),blend);
    return base*(.69+.67*pigment)+pigment*(.061+.11*vein+.046*m.x);
  #endif
}
`;

const finish = `
{
  vec3 p = vPrism.xyz;
  float a = prismTime*.48;
  #if defined(PRISM_MOBILE) || defined(PRISM_TREE)
    float distP = vPrism.w;
    vec3 vision = prismLiving(outgoingLight,p,a);
  #else
    float distP = length((cameraPosition-prismOrigin)-p);
    vec3 faceP = abs(cross(dFdx(p),dFdy(p)));
    bool upright = max(faceP.x,faceP.z) > faceP.y;
    vec2 plane = upright ? vec2(faceP.x>faceP.z?p.z:p.x,p.y) : p.xz;
    vec3 vision;
    #ifdef PRISM_WATER
      vision = prismStrata(outgoingLight,p.xz,cameraPosition-prismOrigin-p,a,0.);
    #else
      if (upright) vision = prismGlass(outgoingLight,plane,a);
      #ifdef PRISM_ROAD
        else if (abs(vSurf-11.)<.48) vision = outgoingLight*vec3(1.32,.93,.58)+vec3(.25,.105,.04);
        else if (vSurf<6.5 || abs(vSurf-9.)<.48)
          vision = prismStrata(outgoingLight,plane,cameraPosition-prismOrigin-p,a,1.-step(4.5,vSurf));
      #endif
      else vision = prismMineral(outgoingLight,plane,a,1.);
    #endif
  #endif
  float vivid = prismPower*(1.-smoothstep(30.,106.,distP));
  if(prismTier>1.5) {
    float waveP = sin(length(p.xz)*1.24+2.1*sin(p.y*.59+a)+a*2.);
    float seamP = .022/(.038+abs(waveP));
    float lumaP = dot(vision,vec3(.25,.62,.13));
    if(prismTier<2.5) {
      vec3 hueP = .55+.45*cos(vec3(0.,2.1,4.2)+waveP*2.4+sin(.83*a)*3.);
      vision = vision*.68 + hueP*(seamP + .96*lumaP);
    } else {
      vec3 ashP = mix(vec3(.056,.067,.145),vec3(.36,.43,.54),smoothstep(.09,.85,lumaP));
      vision = ashP*(.43+.75*lumaP) + vision*.18 + vec3(1.,.2,.045)*seamP;
    }
    vivid = prismPower*(1.-smoothstep(54.,149.,distP));
  }
  outgoingLight = mix(outgoingLight,vision,vivid);
}
`;

const heavens = `
#ifndef ATC_ENV
{
  // Intersect folded ribbons with the celestial sphere, never the viewport.
  float a = .24*prismTime;
  vec3 n = sin(dir*vec3(5.,7.,4.) + a + 1.3*sin(dir.zxy*4.-a*.7));
  float field = n.x*.63 + n.z*.44 + dir.y*5.2 + n.y*.36;
  float crest = sin(field*3. + .8*n.z);
  float band = pow(max(0.,crest),5.);
  float silk = pow(max(0.,cos(15.*field+2.*n.y)),14.);
  vec3 glow = mix(vec3(.61,.115,.48),vec3(.025,.61,.53),.5+.5*n.z);
  vec3 night = vec3(.046,.018,.145)+col*vec3(.18,.115,.27);
  night += glow*(.23+.46*band+.105*silk) + starField(dir,px)*2.65;
  col = mix(col,night,prismPower*(.56+.42*smoothstep(-.03,.22,dir.y)));
  ${vortex}
}
#endif
`;

export function weave(shader, role, uniforms) {
  const {vertexShader:vs,fragmentShader:fs}=shader;
  const sky=role==='sky', river=role==='water';
  const vertex=river?'#include <fog_vertex>':'#include <logdepthbuf_vertex>';
  const pixel=sky?'gl_FragColor = vec4(col, 1.0);':river?'gl_FragColor = vec4(colour,1.);':'#include <opaque_fragment>';
  if(!fs.includes(pixel) || (!sky && !vs.includes(vertex))) return;
  Object.assign(shader.uniforms,{
    prismPower:uniforms.power,prismTime:uniforms.t,prismOrigin:uniforms.origin,
    prismTier:uniforms.tier??{value:1},prismPole:uniforms.pole??{value:[0,0,-1]}
  });
  if(sky) {
    shader.fragmentShader=clock+fs.replace(pixel,heavens+pixel);
    return;
  }
  const moving=role==='tree'||role==='mobile';
  const header=`#define PRISM_${role.toUpperCase()}\n`+both;
  shader.vertexShader=header+vs.replace(vertex,movement+vertex);
  const patterns=moving?living:river?strata:facade+mineral+(role==='road'?strata:'');
  shader.fragmentShader=header+flow+patterns+fs.replace(pixel,
    river?'vec3 outgoingLight=colour;\n'+finish+'colour=outgoingLight;\n'+pixel:finish+pixel);
  if(role==='road') {
    shader.fragmentShader=shader.fragmentShader.replace('vec2 atcST = vWorldXZ;',`
      vec2 atcST = vWorldXZ + prismCurrent(vPrism.xz,.48*prismTime) * .63 * prismPower
        * (1.-smoothstep(24.,85.,length(cameraPosition-prismOrigin-vPrism.xyz)));`);
  }
}
