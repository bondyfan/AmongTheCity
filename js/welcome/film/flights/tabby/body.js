import { Color } from 'three';
import { ease, mix } from '../paths.js';
import { makeLeg } from './legs.js';

// Each section goes from the underside to the spine, turning upwards
// through the throat. The last column moves the skin along the backbone.
const sections = [
  //   z0     y0     z1     y1    width   joint
  [-.193, .190, -.193, .208, .010, 0],
  [-.182, .152, -.172, .254, .049, 0],
  [-.157, .125, -.141, .280, .075, 0],
  [-.127, .116, -.109, .288, .083, 0],
  [-.085, .116, -.080, .285, .077, .27],
  [-.052, .121, -.045, .282, .068, .65],
  [-.015, .118, -.012, .281, .067, 1],
  [ .023, .112,  .020, .280, .072, 1.32],
  [ .061, .113,  .051, .279, .076, 1.69],
  [ .100, .128,  .076, .281, .071, 2],
  [ .136, .158,  .091, .292, .063, 2],
  [ .159, .194,  .099, .305, .057, 2.19],
  [ .171, .223,  .106, .315, .051, 2.47],
  [ .177, .250,  .121, .318, .044, 2.81],
  [ .171, .275,  .146, .311, .031, 3],
];

const ginger = new Color(0xe4a063), sable = new Color(0x884022);
const cream = new Color(0xfdebd3), stroke = new Color(0x9b4726);

function torso(skin, mobile, hip) {
  const steps = mobile ? 3 : 6, color = new Color();
  const count = (sections.length-1)*steps+1;
  const rows = Array.from({length:count},(_,j)=>{
    const i = Math.min(sections.length-2,Math.floor(j/steps));
    const t = j/steps-i;
    return sections[i].map((v,k)=>mix(v,sections[i+1][k],t));
  });
  skin.sweep(count,mobile ? 32 : 56,(j,s,c,v)=>{
    const [z0,y0,z1,y1,w,b] = rows[j];
    const f = (1+c)*.5;
    const x = -w*s, y = mix(y0,y1,f), z = mix(z0,z1,f);
    // Narrow, broken mackerel markings on the flanks, connected along
    // the spine. The fibres in the game's coat map run in the U direction.
    const phase = z*156 + 2.6*c + Math.sin(62*z+4*c) + .38*Math.sin(x*83+c*8);
    const stripe = ease(Math.cos(phase),.02,.76)*ease(c,-.69,-.14);
    const back = ease(c,.86,.993);
    const bib = ease(z,.064,.125)*(1-ease(c,-.38,.05));
    const belly = ease(-c+.04*Math.sin(z*115),.76,.94);
    color.copy(ginger).lerp(sable,.24*f+.58*stripe+.14*back)
      .lerp(cream,Math.max(bib,belly,.34*(1-f)))
      .multiplyScalar(.96+.04*Math.sin(j*39+s*55+c*11));
    const first = Math.floor(b), bone = hip.slot+first;
    skin.vertex(x,y,-z,color,b===first ? bone : [bone,bone+1,b-first],j/(steps*7),v*1.6);
  });
}

const length = .038;
function brush(skin,joint,mobile) {
  const tail = Array.from({length:9},(_,i)=>joint('Tail '+i,0,.219,-.173-i*length));
  const rows = [];
  const n = tail.length*6;
  for (let i=0;i<=n;i++) {
    const t = i/n, band = Math.cos(47*t+.35*Math.sin(21*t));
    const color = ginger.clone().lerp(stroke,ease(band,-.23,.7))
      .lerp(cream,ease(t,.922,.95));
    const r = (.024-.009*t+.002*Math.sin(Math.PI*t)) * (1-.95*ease(t,.954,1));
    const slot = Math.min(tail.length-1,Math.floor(i/6));
    const bone = tail[slot].slot;
    const next = tail[Math.min(slot+1,tail.length-1)].slot;
    const bind = [bone,next,ease(i%6,2,6)];
    rows.push([0,.219,.173+i*length/6,r,r,color,bind]);
  }
  skin.tube(rows,mobile ? 10 : 16,true);
  return tail;
}

// A travelling bend runs outwards from the rump. Use absolute angles
// per link so neither the tail length nor the motion depends on frame rate.
const rest = [-.52,-.96,-1.15,-1.02,-.8,-.52,-.13,.14,.43];
export function swish({hip,tail},u,reduced) {
  let x = hip.position.x, y = hip.position.y+.015, z = hip.position.z-.065;
  for (let i=0;i<tail.length;i++) {
    const bone = tail[i], f = i/(tail.length-1), t = u-.060*f;
    const flick = reduced ? 0 : ease(t,.649,.755)*(1-ease(t,.81,.97));
    const settle = reduced ? 0 : ease(t,.865,.946);
    const yaw = -.24-2.67*f + 1.83*flick*f + .24*Math.sin(t*21)*f*f;
    const pitch = mix(rest[i],.58+.32*Math.cos(f*5),flick) + .26*settle*f;
    // Keep the brush clear of the pavement as the pelvis drops.
    const angle = Math.max(pitch,Math.asin(Math.max(-1,Math.min(1,(.025-y)/length))));
    bone.position.set(x,y,z);
    bone.rotation.set(angle,yaw,0,'YXZ');
    y += length*Math.sin(angle);
    x -= length*Math.cos(angle)*Math.sin(yaw);
    z -= length*Math.cos(angle)*Math.cos(yaw);
  }
}

export function makeBody(skin,joint,mobile) {
  const hip = joint('Pelvis',0,.204,-.108);
  const spine = joint('Spine',0,.209,-.012);
  const chest = joint('Shoulders',0,.212,.093);
  const head = joint('Cat gaze',0,.291,.163);
  torso(skin,mobile,hip);
  const legs = [];
  for (const side of [-1,1]) {
    legs.push(makeLeg(skin,joint,chest,true,side,mobile));
    legs.push(makeLeg(skin,joint,hip,false,side,mobile));
  }
  return {hip,spine,chest,head,legs,tail:brush(skin,joint,mobile)};
}
