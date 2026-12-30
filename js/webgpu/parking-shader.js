import { H } from '../palac/plan.js';
import { end,threshold,axis,parking } from '../palac/garage-plan.js';

const bays=parking.map(([a,b,c,d])=>
  `(all(centre>=vec2f(${a},${b})) && all(centre<vec2f(${c},${d})))`).join(' || ');

// xy is the offset to a real tube in plan metres. The paired tunnel
// lamps occupy a separate row of the same damage and repair texture.
export const parkingSurfaces=/* wgsl */`
fn garageTube(q:vec2f) -> vec3f {
  if(q.y>=${end}.) {
    let row=clamp(round(q.y*.25),${Math.ceil(end/4)}.,${Math.ceil(threshold/4)-1}.);
    let power=textureLoad(emission,vec2i(i32(row),215),0);
    let left=q.x<${axis(end)};
    let delta=vec2f(${axis(end)}+select(2.6,-2.6,left),4.*row)-q;
    return vec3f(delta,select(power.g,power.r,left)*(1.-step(${threshold}.,q.y)));
  }
  let cell=floor(q/8.);
  let centre=cell*8.+4.;
  if(!(${bays})) {return vec3f(0.);}
  let delta=centre-q;
  let live=textureLoad(emission,vec2i(cell)+vec2i(0,196),0).r;
  return vec3f(delta,live);
}

fn garageSurface(v:Varying,style:u32,slot:u32,base:vec3f,n:vec3f,eye:vec3f,aa:f32) -> vec3f {
  let q=vec2f(v.params.x,-v.params.z);
  let h=v.params.y+${H};
  let tunnel=q.y>=${end}.;
  let warm=vec3f(1.,.959,.876);
  if(style==41u) {return base*vec3f(.76,.753,.72);}
  // Paint, signals and the fluorescent lenses share a colour buffer.
  if(style==40u && h>select(.16,2.52,tunnel)) {return base*warm*2.7;}
  let tube=garageTube(q);
  let fixture=vec3f(tube.x,select(2.795,2.92,tunnel)-h,-tube.y);
  let d=max(.015,dot(fixture,fixture));
  let facing=max(0.,dot(n,fixture)*inverseSqrt(d));
  let delta=max(abs(tube.xy)-vec2f(1.05,.08),vec2f(0.));
  let pool=tube.z*exp(-dot(delta,delta)*select(.154,.32,tunnel));
  let height=max(.0,h);
  let bounce=vec3f(.19,.21,.23)*(.89+.25*n.y);
  let direct=warm*pool*(.16+.58*facing)*(1.24-.036*min(d,17.));
  let portal=smoothstep(${threshold-12}.,${threshold}.,q.y)*(1.-frame.ambient.w);
  let light=bounce+direct+vec3f(.34,.39,.45)*portal;
  let ray=reflect(-eye,n);
  let resin=style==39u;
  let grain=(noise(q*46.)-.5)*(1.-smoothstep(.007,.036,aa));
  var rgb=base*light;
  if(resin) {
    let bounds=bones[slot][0];
    let shadow=textureSampleLevel(albedo,texSampler,(q-bounds.xy)*bounds.zw,0.).r;
    let surface=.85+.16*grain+.085*(noise(q*2.4)-.5);
    let joint=mallTile(q*.25,aa*.25);
    rgb*=surface*(1.-.24*joint);
    if(ray.y>.055) {
      // Intersect the reflected ray with the ceiling. Rough resin spreads
      // the specular image of each strip predominantly along the sightline.
      let reach=2.79/ray.y;
      let hit=q+vec2f(ray.x,-ray.z)*reach;
      let reflectTube=garageTube(hit);
      let blur=.16+.033*reach;
      let diff=max(abs(reflectTube.xy)-vec2f(1.1,.07),vec2f(0.));
      let shine=exp(-dot(diff,diff)/(blur*blur));
      let fade=(1.-smoothstep(12.,37.,reach))*smoothstep(-.1,1.,hit.y);
      rgb+=warm*reflectTube.z*fade*shine*(.049+.041*grain+.041*(1.-ray.y));
    }
    rgb*=1.-.77*shadow;
  } else {
    let foot=.63+.37*smoothstep(.0,.57,height);
    let trim=.82+.18*smoothstep(.0,.33,abs(height-3.51));
    let side=.93+.066*n.x+.054*n.z;
    rgb*=foot*trim*side*(1.+.077*grain);
    rgb+=warm*pool*.034*pow(max(0.,dot(ray,fixture)*inverseSqrt(d)),12.);
  }
  // Restrict the mobile pool to vehicle lights on this deck. Never pull
  // street lamps through the ceiling from the road above it.
  if(frame.bounce.w>0. && height<2.55) {
    var bits=lightsAt(v.position);
    while(bits!=0u) {
      let i=firstTrailingBit(bits);
      bits&=bits-1u;
      let lamp=frame.lights[i];
      let toLight=lamp.position.xyz-v.position;
      if(lamp.direction.w<=0. || abs(height+toLight.y-1.)>1.3 || dot(toLight,toLight)>lamp.position.w) {continue;}
      let beam=headlight(lamp,toLight);
      if(beam>.001) {
        let face=max(n.y*.42,dot(n,toLight)*inverseSqrt(max(.01,dot(toLight,toLight))));
        rgb+=base*lamp.color.rgb*beam*(.04+max(.0,face))*.39*streetPath(v.position,toLight);
      }
    }
  }
  return rgb;
}
`;
