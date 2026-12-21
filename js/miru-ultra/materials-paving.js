import { APRON } from './apron.js';

// The three atlases share the same 8 × 16 addresses. The green and blue
// finish channels have extra gain to preserve small differences in the scan.
export function finish(ortho) {
  return /* glsl */ `
  ${ortho ? 'uniform sampler2D uShadow;' : ''}
  uniform sampler2D uBlocks, uFacets, uFinish;
  uniform float uPavingMix;
  struct StoneSample {
    vec3 albedo;
    vec2 slope;
    float rough;
  };

  // Integral of a narrow band over the approximate pixel footprint.
  float stripCoverage(float d, float halfWidth, float px) {
    return clamp((halfWidth + px*.5 - d)/px, 0., min(1.,2.*halfWidth/px));
  }

  StoneSample laidGranite(vec2 st, vec2 dx, vec2 dy) {
    vec2 pixel = max(abs(dx) + abs(dy), vec2(.0006));
    float near = 1. - smoothstep(.032,.16,pixel.x);
    float k = abs(st.y), side = step(2.67,k);
    float track = abs(k-.87);
    float wear = exp(-6.*track*track) + .57*exp(-2.*abs(k-5.8));

    // Twenty-five courses between the slot drains. The two pavement runs
    // restart at the kerbs. Vary bond, stone size and orientation in metres.
    float across = st.y/.204 + .5;
    if (side > .5) across = sign(st.y)*(13.+(k-2.79)/.204);
    float row = floor(across);
    float pitch = .35+.098*atcHash(vec2(row,11.));
    float along = st.x/pitch + atcHash(vec2(13.,row));
    vec2 cell = vec2(floor(along),row);
    float tile = floor(atcHash(cell+83.)*128.);
    vec2 index = vec2(mod(tile,8.),floor(tile*.125));
    float salt = atcHash(cell + 17.);
    float tone = atcHash(cell + 36.);
    vec2 flip = 2.*step(vec2(.5),vec2(salt,tone)) - 1.;
    vec2 size = vec2(pitch,.204);
    vec2 q = fract(vec2(along,across))-.5;
    vec2 scale = vec2(.125,.0625);
    vec2 uv = (index+.5 + q*flip)*scale;
    // Do not differentiate the discontinuous atlas address. The footprint
    // is the projection of the pavement, even across a mortar joint.
    vec2 ux = dx*flip*scale/size, uy = dy*flip*scale/size;
    vec3 rock = textureGrad(uBlocks,uv,ux,uy).rgb;
    vec3 field = textureGrad(uFinish,uv,ux,uy).rgb;
    vec2 slope = (textureGrad(uFacets,uv,ux,uy).rg-.5)*flip;
    float y = dot(rock,vec3(.30,.59,.11));

    // Weathered granite, from blue-grey to warm feldspar. A whole slab
    // varies in tone, while traffic polishes a continuous path across it.
    float patina = atcNoise(st*.47);
    float dust = atcNoise(st*.16+11.);
    vec3 stone = mix(rock*vec3(.90,1.,1.19),vec3(y),.48);
    stone = max(vec3(.051),.256+(stone-.131)*2.18);
    stone *= 1. + near*(.28*(tone-.5)+vec3(.11,.02,-.12)*(salt-.5));
    stone *= (.93+.17*dust-.08*wear-.07*side);
    stone *= 1.-vec3(.11,.15,.22)*smoothstep(.45,.84,.64*patina+.36*dust);

    // Recessed sand, with the scan's pits and chipped edges kept in the
    // lighting. Give intact bevels a lighter lip at walking distance.
    vec2 edges = (.5-abs(q))*size;
    vec2 bevel = 1.-smoothstep(vec2(.001),.007+pixel*.41,edges);
    vec2 cut = clamp((.0018+pixel*.5-edges)/pixel,vec2(0.),min(vec2(1.),.0036/pixel));
    float joint = max(max(cut.x,cut.y), .7*smoothstep(.50,.90,field.g)*near);
    float cavity = 1.-field.r;
    stone *= 1.+near*(.15*max(bevel.x,bevel.y)+.11*(field.b-.58));
    stone = mix(stone,vec3(.221,.189,.148)*(.81+.42*patina),joint);
    stone *= max(.40,1.04-1.11*cavity-.23*joint);
    slope = clamp(slope*vec2(1.69,2.24),-.72,.72);
    slope += .17*bevel*sign(q)*(1.-joint);
    // Broaden the specular lobe even on the smoothest dry stones. Keep
    // the sharp, low-angle reflections for rain and the slot's metal lips.
    float rough = clamp(.46+.39*field.g+.21*(salt-.5)*near-.12*wear+.23*joint,.415,.94);

    // Sawn stone shoulders, a bevel down into the channel, metal lips,
    // a dark open slot and short bridges at the ends of the drain units.
    float channel = k-2.67, d = abs(channel);
    float py = pixel.y;
    float curb = stripCoverage(d,.120,py);
    float lip = stripCoverage(d,.026,py);
    float seam = abs(fract((st.x+.17)/1.20)-.5)*1.20;
    float crossCut = stripCoverage(seam,.003,pixel.x);
    float bridge = stripCoverage(seam,.016,pixel.x);
    float slot = stripCoverage(d,.012,py)*(1.-bridge);
    float outer = stripCoverage(abs(d-.120),.004,py);
    float rim = stripCoverage(abs(d-.021),.003,py);
    float grit = curb > .001 ? textureGrad(uBlocks,fract(st*.083),dx*.083,dy*.083).g : 0.;
    vec3 edge = vec3(.34,.315,.285)*(.69+grit*1.85+.17*patina);
    edge *= 1.-.55*crossCut;
    stone = mix(stone,edge,curb);
    stone = mix(stone,vec3(.175,.162,.135)*(.68+2.6*grit),lip);
    stone *= 1.-.52*outer;
    stone += vec3(.25)*rim;
    stone *= 1.-.946*slot;
    stone *= 1.-.26*exp(-7.*d);
    float tilt = (lip*.48+curb*.095)*(1.-slot)-.38*outer;
    slope = mix(slope,vec2(0.,-sign(st.y*channel)*tilt),curb);
    rough = mix(mix(rough,.64,curb),.32,lip-slot);

    // Preserve the game's live contact map and square cast-iron tree pits.
    vec2 sm = vec2(1./256.,1./32.);
    vec2 contact = textureGrad(uShadow,st*sm+vec2(0.,.5),dx*sm,dy*sm).rg;
    float grate = smoothstep(.16,.68,contact.r-contact.g);
    float bar = abs(fract(st.x*14.)-.5)/14.;
    float rods = stripCoverage(bar,.012,pixel.x);
    stone = mix(stone,vec3(.021,.017,.013)+vec3(.195,.161,.122)*rods,grate);
    stone *= (1.-.56*contact.r)*(1.-.27*smoothstep(6.6,10.,k));
    slope *= (1.-.92*grate)*near;
    return StoneSample(stone,slope,rough);
  }
  `;
}

export function samplePaving(ortho) {
  return /* glsl */ `
  ${ortho ? `
    vec2 pavingST = miruST((cameraPosition-vViewPosition*mat3(viewMatrix)).xz);
    ${APRON}
    float stoneK = max(miruZone(pavingST),apron)*uMiru*(1.-uWeather.x);
  ` : ''}
  float finishK = stoneK*uPavingMix*(1.-smoothstep(20.,48.,length(vViewPosition)));
  vec2 paveDx = dFdx(pavingST), paveDy = dFdy(pavingST);
  StoneSample paving;
  if (finishK > .001) {
    paving = laidGranite(pavingST,paveDx,paveDy);
    ${ortho ? 'paving.albedo *= 1.-.40*uWeather.y;' : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb,paving.albedo,finishK);
  }
  `;
}

export function shadePaving(ortho) {
  return /* glsl */ `
  if (finishK > .001) {
    // The local axes are the columns of the inverse street transform.
    vec2 slopeXZ = mat2(.9259,-.3778,.3778,.9259)*paving.slope;
    vec3 facet = normalize(nonPerturbedNormal + mat3(viewMatrix)*vec3(slopeXZ.x,0.,slopeXZ.y));
    float damp = ${ortho ? 'uWeather.y' : 'wetK'};
    float dry = ${ortho ? '1.' : '(1.-snowK)*(1.-filmK)'};
    normal = normalize(mix(normal,facet,finishK*dry));
    roughnessFactor = mix(roughnessFactor,mix(paving.rough,.29,damp),finishK*dry);
  }
  #include <lights_physical_fragment>
  ${ortho ? 'material.specularColor *= finishK; material.specularF90 *= finishK;' : ''}
  `;
}
