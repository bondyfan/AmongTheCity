import { ease } from '../paths.js';
import { swish } from './body.js';
import { plant } from './legs.js';

const pulse = (u,start,peak,end) => ease(u,start,peak)*(1-ease(u,peak,end));

function attention({head,ears,eyes},u,reduced,night) {
  const alert = reduced ? .84 : ease(u,.634,.683);
  const flinch = reduced ? 0 : pulse(u,.653,.702,.769);
  const pass = reduced ? 0 : ease(u,.788,.90);
  const turn = reduced ? .29 : -.70 + 1.18*alert - .31*ease(u,.67,.75)
    - .33*ease(u,.738,.822) - 1.04*pass + .22*ease(u,.95,1);
  const tilt = reduced ? -.10 : .31-.48*alert+.23*ease(u,.749,.822)
    -.24*ease(u,.875,.971);
  head.rotation.set(tilt,turn,.06-.12*alert+.13*pass,'YXZ');
  head.position.x = .023*Math.sin(turn);
  for (let i=0;i<2;i++) {
    const side = i ? 1 : -1;
    const swivel = reduced ? 0 : pulse(u-.009*i,.611,.646,.690);
    const flatten = reduced ? 0 : pulse(u-.006*i,.653,.741,.92);
    ears[i].rotation.set(-.10-.51*flatten+.17*swivel,
      side*(.49-.33*alert+.63*flatten)+.24*swivel,-side*(.14+.52*flatten),'YXZ');
    const {lid,pupil} = eyes[i];
    const blink = reduced ? 0 : pulse(u,.566,.586,.610)+pulse(u,.922,.939,.965);
    lid.scale.y = (.78+.22*alert-.07*flinch)*(1-.96*blink);
    pupil.scale.x = .64+.39*night+.70*alert-.19*pass;
    pupil.position.x = reduced ? 0 : .0015*swivel-.0017*pulse(u,.745,.816,.899);
  }
}

// Keep all four paws planted while the head and ears follow the camera.
export function animate(rig,u,reduced,sky) {
  const {motion,hip,spine,chest,head,legs}=rig;
  const breath = reduced ? 0 : .003*Math.sin(u*29);
  const attentionTime = reduced ? .67 : .69*ease(u,.12,.87);
  const lift = .027*ease(attentionTime,.575,.684);
  motion.position.set(0,0,0);
  hip.position.set(0,.204, -.108);
  chest.position.set(0,.212+breath,.093);
  spine.position.set(0,.208+breath*.5,-.012);
  head.position.set(0,.29+breath+lift,.163);
  attention(rig,attentionTime,reduced,sky?.nightK ?? 0);
  for (const leg of legs) plant(leg,0,0,leg.front ? .08 : .55,0);
  swish(rig,u,reduced);
}
