import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';
import { clamp } from './plan.js';
import { liveCrowd } from './peopleLive.js';
import { hallGuests } from './guests.js';
import { indoorProfile,indoorProfiles } from '../indoor-light/profiles.js';

const {sin,cos,PI}=Math;
function dress(g,i,light) {
  const avatar=g.avatar;
  const seed=g.seed;
  const c=makeCitizen({seed,avatar,indoors:true,archetype:g.archetype,
    height:g.height??1.64+.21*((seed%71)/70)}, {faceDetail:true});
  c.group.scale.setScalar(PLAYER_SCALE);
  c.group.name='club-'+g.role;
  const mesh=c.parts.cluster;
  // Keep the high resolution wardrobe texture, but give each person the
  // coloured stage wash, including when daytime sunlight is above the cellar.
  const source=mesh.material, mat=mesh.material=source.clone();
  if(light?.profile==='dance-person')indoorProfiles.set(mat,light);
  else indoorProfile(mat,'club-guest');
  mat.customProgramCacheKey=()=> 'dance-floor-'+source.type;
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge = 1.0 - clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
      vec3 wash = totalEmissiveRadiance;
      outgoingLight = min(outgoingLight*.081, diffuseColor.rgb*.068)
        + diffuseColor.rgb*wash*(.15+.117*normal.y+.07*normal.x)
        + wash*pow(edge,3.)*.126;
      #ifdef TONE_MAPPING
        outgoingLight /= max(1., toneMappingExposure*1.22);
      #endif
      #include <opaque_fragment>`);
  };
  return {phase:(seed%913)/913*PI*2,style:i%5,...g,c,source,mat,seed};
}

export function dance(j,q,b,style,pulse) {
  const half=b*.5+q, beat=b+.43*sin(q), lift=.5+.5*sin(beat), step=sin(half);
  const energy=1+.1*pulse;
  // Weight transfers onto the extended leg as the other heel comes up.
  const bend=.14+lift*(style===1?.36:.24);
  j.body.position.x+=.103*step;
  j.body.position.y-=.82*(1-cos(bend));
  j.torso.rotation.set(-.06-.1*lift,.24*cos(half),.15*step);
  j.head.rotation.set(.11*cos(beat),-.18*sin(half),-.085*step);
  for(const side of ['L','R']) {
    const s=side==='L'?-1:1;
    const free=Math.max(0,-s*step);
    j['leg'+side].rotation.set(bend+.18*free,.12*s,.13*s-.08*step);
    j['knee'+side].rotation.x=-2*bend-.16*free;
    const foot=j['foot'+side];
    if(foot) foot.rotation.x=bend;
    const arm=j['arm'+side], elbow=j['elbow'+side];
    const wave=sin(beat+s*.6), chorus=clamp(2.5*sin(half*.24+q));
    let up=.16+.18*wave, wide=.25, fold=.85+.25*wave;
    if(style===0) { up+=chorus*(s>0?2.55:1.83); wide+=.2*step*s; }
    if(style===1) { up+=.55+.47*step*s; fold=1.25-.4*step*s; }
    if(style===2) { wide+=.58+.29*wave; fold+=.67; up+=.12; }
    if(style===3) { up+=s>0?1.95+.56*wave:.16; wide+=.24; }
    if(style===4) { up+=.55+chorus*1.7; wide+=.6-.42*chorus; fold=.42+.35*wave; }
    arm.rotation.set(up*energy,.18*s*step,s*wide);
    elbow.rotation.x=fold;
  }
}

export function crowd(root,p,plan) {
  plan.guests??=hallGuests(p,plan);
  const light=plan.entrance ? null : indoorProfiles.get(root);
  return liveCrowd(root,p,plan,(g,i)=>dress(g,i,light));
}
