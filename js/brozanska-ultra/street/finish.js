import { STONE, STONE_ZONE } from '../../miru-material.js';

// Two original, linear data maps. Grit stores crushed stone reflectance,
// the two derivatives of its height and fine fractures. Repairs stores
// resurfacing, cut edges and branching sealed cracks (32 x 16 metres).
const material = /* glsl */ `
  uniform sampler2D uChips, uRepairs;
  uniform float uBrozanska, uCrossing;
  const mat2 broBasis = mat2(.98005,.1987,-.1987,.98005);
  struct StreetFinish {
    vec3 albedo;
    vec2 tilt;
    float rough;
    float wheels;
    float paint;
    float drain;
  };

  float band(float distanceToLine, float halfWidth, float px) {
    return clamp((halfWidth + .5*px - distanceToLine)/px, 0., min(1.,2.*halfWidth/px));
  }

  float roadCentre(vec2 p) {
    float turn = max(0.,-39.2-p.x);
    return p.y + .0009*p.x + .039*max(0.,p.x-4.85) - .102*turn - .111*max(0.,turn-10.2);
  }

  // The junction pad has no lane UVs. Reconstruct the wheel paths in
  // metres so they carry through from both streets into the thermoplastic.
  float trafficWear(vec2 p) {
    float main = roadCentre(p);
    float side = p.x - 4.846 + mix(.009,.046,step(0.,p.y))*p.y;
    float wander = .11*(atcNoise(vec2(.14*p.x,14.))-.5);
    float d = abs(abs(main+wander)-1.84)-.84;
    float e = abs(abs(side)-1.82)-.81;
    float along = exp(-8.8*d*d)*(1.-smoothstep(3.2,4.35,abs(main)));
    float across = exp(-10.*e*e)*(1.-smoothstep(3.,4.1,abs(side)));
    return max(along, .81*across);
  }

  // Signed approximate distance to the inner kerb as it turns into
  // K Labišti. Keep the two open mouths clear of longitudinal stains.
  float marginDistance(vec2 p) {
    float left = step(0.,p.y), east = step(4.85,p.x);
    float tangent = mix(mix(-5.05,-5.65,left),mix(15.18,14.16,left),east);
    float along = (p.x-tangent)*(1.-2.*east);
    float across = 4.22-abs(roadCentre(p));
    vec2 arc = vec2(max(0.,along),min(0.,-across-6.));
    return length(arc)-6.;
  }

  // Six bars, dimensions and orientation of the original crossing.
  float stripeDistance(vec2 p, vec2 px, out float aa) {
    vec2 stripe = mat2(.99892,-.0463,.0463,.99892)*(p-vec2(4.875,3.664));
    float col = clamp(floor(stripe.x/1.03+3.),0.,5.)-2.5;
    vec2 border = abs(stripe-vec2(col*1.03,0.))-vec2(.275,1.8);
    aa = clamp(.55*(border.x>border.y ? px.x : px.y),.001,.27);
    return max(border.x,border.y);
  }

  StreetFinish tarmac(vec2 p, vec2 dx, vec2 dy, vec4 chips, float marking) {
    vec2 px = max(abs(dx)+abs(dy), vec2(.0008));
    float haze = max(px.x,px.y);
    float close = 1.-smoothstep(.028,.16,haze);
    vec2 jiggle = .024*(chips.gb-.5);
    vec2 span = vec2(32.,16.);
    vec3 cut = textureGrad(uRepairs,(p+vec2(19.,8.)+jiggle)/span,dx/span,dy/span).rgb;
    float tar = clamp(.94*cut.g+1.22*cut.b,0.,1.);
    float repair = cut.r;
    float age = atcNoise(p*.36);
    float dust = atcNoise(p*1.77+4.);
    vec4 stone = textureGrad(uChips,p.yx*vec2(-.29,.29),dx.yx*vec2(-.29,.29),dy.yx*vec2(-.29,.29));
    float grain = (chips.r-.52) + .62*(stone.r-.52);
    float wear = trafficWear(p)*(.87+.22*dust);
    float edge = marginDistance(p)+jiggle.x*2.;
    float gutter = 1.-smoothstep(.03,.38,abs(edge));
    float wash = 1.-smoothstep(.01,.115,abs(edge-.19));
    float lip = 1.-smoothstep(.016,.09,abs(edge));
    // Lighter exposed aggregate, a bituminous seal and a darker,
    // smoother fresh lift. Both the paint and the water use this relief.
    float freckles = (1.-chips.a)*close;
    float pits = freckles*smoothstep(.42,.82,dust);
    vec3 base = mix(vec3(.118,.118,.121),vec3(.068,.067,.070),repair);
    base *= .81+.31*age+.14*dust;
    base *= 1.-.142*wear-.45*tar-.37*pits;
    base *= max(.24, 1.+(1.07-.23*wear)*grain+.48*max(0.,grain));
    base += vec3(.026,.017,.007)*max(0.,grain)*(.38+dust);
    base *= mix(vec3(1.),vec3(1.13,1.02,.87),wash);
    base *= 1.-.17*gutter-.52*lip-.32*wash*(1.-dust);
    // A little loose aggregate washed up against the foot of the curb.
    float silt = (1.-smoothstep(.02,.19,abs(edge)))*close;
    base += vec3(.24,.16,.075)*silt*smoothstep(.22,.62,grain)*(.37+dust);
    float collar = abs(length(p-vec2(.75,-1.13))-.36);
    base *= 1.-.38*(1.-smoothstep(.0,.038,collar+.023*grain));
    float rough = .87-.18*wear-.12*repair-.25*tar+.13*grain;
    vec2 slope = .51*(chips.gb-.5) + .29*vec2(stone.b-.5,.5-stone.g);
    slope *= (1.-.37*wear-.56*tar) * close;

    float aa;
    float sdf = stripeDistance(p,px,aa);
    float flake = (grain+.4*(dust-.5))*close;
    float paint = max(marking,uCrossing*(1.-smoothstep(-aa,aa,sdf+.018*flake)));
    if (paint > 0.) {
      float tip = smoothstep(-.095,0.,sdf)*uCrossing*(1.-marking);
      float exposed = smoothstep(.40,.86,.75*flake+.435*wear+.16*tip+.24*(age-.35));
      float splits = (1.-stone.a)*1.75+freckles;
      float missing = clamp(exposed + (splits*.73+tar*.84)*close,0.,.99);
      paint *= 1.-missing;
      vec3 white = vec3(.74,.69,.635)*(.99-.15*wear+.166*grain-.09*dust);
      base = mix(base,white,paint);
      rough = mix(rough,.68-.13*wear+.09*grain,paint);
      slope *= 1.-.54*paint;
    }
    return StreetFinish(base,slope,rough,wear,paint,gutter);
  }

  StreetFinish pavement(vec2 p, vec2 dx, vec2 dy, vec4 chips, float run, float across) {
    vec2 px = max(abs(dx)+abs(dy),vec2(.0007));
    float grain = chips.r-.52;
    float stain = atcNoise(p*.83);
    float nearK = 1.-smoothstep(.07,.24,max(px.x,px.y));
    float row = floor(across/.185);
    vec2 size = vec2(.32,.185);
    vec2 st = vec2(run,across)/size + vec2(.5*mod(row,2.),0.);
    vec2 local = (fract(st)-.5)*size;
    float block = atcHash(floor(st)+17.);
    float wear = atcHash(floor(st)+31.);
    vec2 d = .5*size-abs(local)+grain*.002;
    float joint = max(band(d.x,.0035,px.x),band(d.y,.0035,px.y));
    float bevel = max(band(d.x,.009,px.x),band(d.y,.009,px.y));
    vec2 tilt = sign(local)*vec2(band(d.x,.009,px.x),band(d.y,.009,px.y));
    float soil = smoothstep(.51,.76,abs(across-.74))*(.44+.56*stain);
    vec3 slab = mix(vec3(.247,.226,.194),vec3(.331,.311,.278),block*nearK+.5*(1.-nearK));
    slab *= 1. + .13*(stain-.5) + .29*grain + .07*(wear-.5)*nearK;
    slab *= 1. + nearK*(.09*bevel-.58*joint) - .29*soil;
    slab *= mix(vec3(1.),vec3(1.04,1.,.88),soil);
    return StreetFinish(slab,(.26*tilt+.19*(chips.gb-.5))*nearK,.86-.12*joint,0.,0.,0.);
  }
`;

const zone = /* glsl */ `
  // vWorldXZ is wrapped in 4800 m tiles by the base street shader.
  vec2 broPoint = (vWorldXZ-vec2(1618.75,1044.94))*broBasis;
  vec2 broX = dFdx(broPoint), broY = dFdy(broPoint);
  vec2 walk = vec2(vUv.x*256.,(vUv.y-.5)*16.);
  vec2 walkX = dFdx(walk), walkY = dFdy(walk);
  float broType = floor(vSurf+.5);
  float broK = uBrozanska*(1.-smoothstep(39.,63.,length(vViewPosition)))*
    (1.-smoothstep(40.,58.,abs(broPoint.x)))*(1.-smoothstep(8.,13.,abs(broPoint.y)));
  bool onRoad = broType == 6. || broType == 11.;
  bool onWalk = broType == 12. && vUv.y >= .49;
  bool onCurb = broType == 7. && vUv.y > .05 && vUv.y < .45;
  if (!(onRoad || onWalk || onCurb)) broK = 0.;
`;

const sample = /* glsl */ `
  // The high-detail finish fades before the far LOD. Retain the underlying
  // white bars for the full lifetime of the replacement geometry.
  if (uCrossing>.5 && broK<.999 && broType==6. && length(broPoint-vec2(4.875,3.664)) < 4.) {
    float aa;
    float sdf = stripeDistance(broPoint,abs(broX)+abs(broY),aa);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.69,.67,.61),1.-smoothstep(-aa,aa,sdf));
  }
  StreetFinish bro;
  if (broK>.001) {
    vec4 grit = textureGrad(uChips,broPoint*.59,broX*.59,broY*.59);
    if (onCurb) {
      float grime = atcNoise(vec2(walk.x*1.38,vUv.y*7.));
      float face = 1.-smoothstep(.10,.21,vUv.y);
      float crack = abs(fract(walk.x+.5)-.5);
      float joint = band(crack,.008,max(.001,abs(walkX.x)+abs(walkY.x)));
      float fleck = grit.r-.52;
      float rim = 1.-smoothstep(.003,.024,abs(vUv.y-.2));
      float segment = atcHash(vec2(floor(walk.x),37.));
      vec3 kerb = vec3(.245,.224,.198)*(.72+.41*segment+.23*grime+.43*fleck);
      kerb *= (1.-.69*joint)*(1.-.44*face+.16*rim);
      bro = StreetFinish(kerb,vec2(0.),.87,0.,0.,0.);
    } else if (onWalk) {
      bro = pavement(broPoint,walkX,walkY,grit,walk.x,walk.y);
    } else {
      bro = tarmac(broPoint,broX,broY,grit,step(10.,broType));
      gutter = mix(gutter,bro.drain,broK);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb,bro.albedo,broK);
  } else broK = 0.;
`;

const shade = /* glsl */ `
  if (broK>.001) {
    vec2 tangent = broBasis*bro.tilt;
    vec3 facet = normalize(nonPerturbedNormal+mat3(viewMatrix)*vec3(tangent.x,0.,tangent.y));
    float dryK = broK*(1.-snowK)*(1.-filmK);
    normal = normalize(mix(normal,facet,dryK));
    roughnessFactor = mix(roughnessFactor,mix(bro.rough,.29,wetK),dryK);
  }
  #include <lights_physical_fragment>
`;

export function finishStreet(shader) {
  // Before snow and standing water, preserve footprints and contact light.
  const snow = 'snowK = drift * cover';
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', material + '\nvoid main() {')
    .replace(STONE_ZONE, STONE_ZONE + zone)
    .replace('if (stoneK < .999)', 'if (stoneK < .999 && broK < .999)')
    .replace(STONE, STONE + sample)
    .replace(snow, `
      if (broK>.001 && onRoad) {
        float clear = (1.-.86*bro.wheels)*(1.-.9*bro.paint);
        float banks = mix((.06+.48*smoothstep(.42,.69,grit))*clear,.88,bro.drain);
        drift = mix(drift,banks,broK);
      }
      ` + snow)
    .replace('#include <lights_physical_fragment>', shade);
}
