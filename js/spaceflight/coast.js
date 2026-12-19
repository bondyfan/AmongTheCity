import { metresPerDegree } from '../regions.js';
import { CAPE_FRAME } from '../cape/site.js';
import { smooth } from './profile.js';

// The two orthophotos at each site have the same centre as the launch mount.
// Match the walking projection in the overlap with the ground renderer.
const {mPerLat,mPerLon}=metresPerDegree(CAPE_FRAME.origin.lat);
export const surveyKm=[mPerLon*.00004,mPerLat*.00004];
export const detailRatio=.04/.0128;

export function surveyMaps(id) {
  return {launch:'launch',coastIR:'launch-ir',marsh:id+'-bay',apron:id+'-pad',infrared:id+'-ir'};
}

export function coastView(altitude, eyeY) {
  // Keep opaque foreground geometry in the depth buffer during boarding.
  // The regional survey replaces progressively closer ground as we climb.
  const blend=smooth(78,215,altitude);
  return {
    blend,
    survey:smooth(18,44,eyeY),
    foreground:194*(1-blend)+1,
  };
}

// Near-infrared band 4 gives a continuous water mask independent of the
// coarse bathymetry used by boats. All textures have matching geographic UVs.
export const coastGLSL=`
uniform sampler2D marsh, apron, infrared, coastIR;
uniform vec2 surveyKm, coverage;
uniform float detailRatio, survey, foreground;

vec3 capeSurface(vec3 base, vec2 uv, vec2 km, float view, inout float water) {
  vec3 aerial=texture2D(launch,uv).rgb;
  float ir=mix(1.,texture2D(coastIR,uv).r,coverage.x);
  vec2 bayUV=.5+km/surveyKm;
  vec2 padUV=.5+km/surveyKm*detailRatio;
  float nearWeight=edge(bayUV)*coverage.y;
  vec3 local=texture2D(marsh,bayUV).rgb;
  // Feather the offshore image boundary at SLC-40 where there are no pixels.
  nearWeight*=smoothstep(.035,.22,local.b+local.g);
  aerial=mix(aerial,local,nearWeight);
  aerial=mix(aerial,texture2D(apron,padUV).rgb,edge(padUV)*coverage.y);
  ir=mix(ir,texture2D(infrared,bayUV).r,nearWeight);
  float flood=1.-smoothstep(.16,.42,ir);
  float openSea=smoothstep(.04,.18,aerial.b-aerial.r);
  // Water beyond the NAIP footprint is the Atlantic, including black no-data.
  float offshore=max(smoothstep(-.075,0.,min(uv.x-.675,uv.y-.331)),
                     smoothstep(-.075,0.,min(uv.x-.39,uv.y-.899)));
  openSea=max(openSea,max(offshore,1.-smoothstep(.04,.28,aerial.g+aerial.b)));
  float surf=max(openSea,flood);
  vec2 p=km*vec2(36.,92.);
  float ripple=noise(p+time*vec2(.21,-.37))-.5;
  ripple+=.57*(noise(p.yx*2.7+time*.63)-.5);
  float breeze=1.-smoothstep(.15,1.4,length(fwidth(p)));
  float bank=noise(km*4.3);
  vec3 creek=mix(vec3(.07,.17,.18),vec3(.18,.31,.29),bank);
  vec3 ocean=mix(vec3(.065,.235,.406),vec3(.055,.41,.50),bank*.44+.26);
  vec3 bed=mix(creek,ocean,openSea);
  bed+=ripple*breeze*.058;
  bed=mix(bed,vec3(.52,.675,.76),.44*pow(1.-view,3.));
  vec3 rgb=mix(aerial,bed,surf*mix(.68,.92,openSea));
  // The surveys are already sunlit. Leave headroom for the daylight term
  // on the concrete roads and keep the vegetation darker than the sand.
  float weight=edge(uv)*(1.-smoothstep(5.,29.,heightKm));
  vec3 terrain=(rgb-.38)*1.04+vec3(.295,.31,.29);
  terrain-=.15*smoothstep(vec3(.53),vec3(1.),terrain);
  rgb=mix(rgb,terrain,(.54+.46*nearWeight)*(1.-surf));
  water=mix(water,surf,weight);
  return mix(base,max(rgb,vec3(.01)),weight);
}
`;
