import { MathUtils, Quaternion, Vector3 } from 'three';
import { LIP, NECK, CUP_RIM, CUP_RADIUS } from './props.js';

// Local dialogue clock. The effects stem belongs to the director.
export const shout = .10, gunshot = 3.92;
const up = new Vector3(0,1,0), roll = new Vector3(0,0,1), across = new Vector3(1,0,0);
const { smoothstep, lerp } = MathUtils;
const beat = (t,start,peak,end) => smoothstep(t,start,peak)-smoothstep(t,peak,end);
const reach = t => smoothstep(t,.46,1.02)-smoothstep(t,2.04,2.52);
const recoil = t => beat(t,1.95,2.34,3.04);
const settle = t => smoothstep(t,2.12,2.86);
const shrug = t => beat(t,2.44,2.83,3.38);
const sip = t => smoothstep(t,3.34,3.99)-smoothstep(t,4.32,4.64);

// The same moving rim supplies the spill's release points and the right
// wrist. Until the last sip it depends only on local time, never frame rate.
export function cupTrack(b,reduced) {
  const pitch = new Quaternion(), rim = new Vector3();
  return (t,position,rotation) => {
    const hand = reach(t), push = recoil(t), drink = sip(t);
    const tip = beat(t,2.045,2.225,2.52)-.22*beat(t,2.52,2.68,2.93);
    const jerk = reduced ? 0 : beat(t,gunshot+.08,gunshot+.19,gunshot+.44);
    rotation.setFromAxisAngle(roll,-.067-.06*push-.91*drink+.31*tip+.145*jerk)
      .multiply(pitch.setFromAxisAngle(across,.68*tip-.16*jerk));
    position.set(.192+.135*hand+.134*push+.084*settle(t)-.05*tip,
      b.y+1.172-.139*hand-.084*push+.064*shrug(t)+.086*tip,
      -.096-.175*hand-.12*push+.085*tip);
    if (drink) {
      rim.set(CUP_RADIUS,CUP_RIM,0).applyQuaternion(rotation);
      position.lerp(b.lips().sub(rim),drink);
    }
  };
}

export function play(a,b,glass,paper,placeCup,reduced) {
  const pos = new Vector3(), rim = new Vector3();
  const turn = new Quaternion(), tilt = new Quaternion();
  const y = (a.y+b.y)*.5;
  return t => {
    const ease = (start,end) => smoothstep(t,start,end);
    const drink = 1-ease(.38,.93), grab = reach(t);
    const tug = beat(t,1.05,1.41,1.78), pull = beat(t,1.35,1.73,2.12);
    const brace = ease(1.22,1.84)-ease(2.05,2.54);
    const press = ease(1.28,1.76)-ease(2.04,2.36);
    const kick = recoil(t), step = ease(2.12,2.59);
    const weight = beat(t,2.48,2.66,3.09);
    const relax = settle(t), reply = shrug(t), drinkAgain = sip(t);
    const breathe = Math.sin(t*3);
    const stop = .73*beat(t,1.05,1.21,1.4)+.48*beat(t,1.4,1.52,1.65)+.89*beat(t,1.68,1.84,2.05);
    const okay = .55*beat(t,2.4,2.64,2.83)+.89*beat(t,2.87,3.09,3.35);

    // One report from offscreen. Shoulders flinch first, knees take the
    // weight a beat later. Neither man is struck. Both feet stay planted.
    // The reduced cut has the original dialogue track without effects.
    const dt = reduced ? -1 : t-gunshot;
    const startle = beat(dt,.068,.17,.42);
    const duck = smoothstep(dt,.115,.32)-.24*smoothstep(dt,.32,.61);
    const shield = smoothstep(dt,.11,.34);
    const bend = smoothstep(dt,.16,.39);
    const guard = smoothstep(dt,.145,.42);
    a.pose(.04*tug+.133*brace-.038*kick-.03*bend, .018*tug+.046*brace+.083*bend,
      .075+.015*breathe+.078*tug+.17*brace-.086*kick+.18*bend, .13*brace-.08*tug-.16*guard,
      .39*drink-.24*beat(t,.48,.95,1.39)-.09*stop-.14*bend, -.33*drink-.12-.25*guard,
      stop,0);
    b.pose(.046*grab-.092*kick-.138*relax+.032*duck, .032*grab+.046*kick+.046*weight+.025*relax+.088*duck,
      .06+.21*grab-.09*tug+.058*pull-.21*kick-.019*breathe+.13*duck, -.12*grab+.13*kick+.095*startle,
      -.23*(1-ease(.97,1.44))-.13*grab+.097*kick-.16*reply+.29*drinkAgain-.24*startle-.13*duck,
      -.21+.26*drinkAgain-.32*shield, okay, 1-ease(.87,1.02)+ease(2.04,2.19),step);

    // Constrain the bottle at the lip, then let its two grips oppose one
    // another. A short counter-rotation follows the release of the neck.
    const tip = 1.59+.19*beat(t,0,.29,.55);
    const snap = beat(t,2.04,2.22,2.46)-.42*beat(t,2.46,2.61,2.94);
    glass.quaternion.setFromAxisAngle(up,-.47*drink)
      .multiply(tilt.setFromAxisAngle(roll,lerp(.055-.23*tug+.22*pull+.14*kick-.27*snap+.31*guard,tip,drink)));
    rim.set(0,LIP,0).applyQuaternion(glass.quaternion);
    glass.position.set(-.064+.146*tug-.05*pull-.128*ease(1.94,2.5)-.056*snap-.061*guard,
      y+1.215+.047*tug+.05*pull-.154*ease(1.94,2.68)+.01*breathe+.084*guard,
      .24+.06*pull+.06*guard).lerp(a.lips().sub(rim),drink);
    a.front(glass.position,glass.quaternion);
    rim.set(0,NECK,0).applyQuaternion(glass.quaternion).add(glass.position);

    // Let go before the retreating step. An empty hand opens towards the
    // other actor during the reply, then comes up to protect the cheek.
    const palm = beat(t,2.75,3.21,3.86);
    const grip = ease(.46,1.02)-ease(2.04,2.33);
    pos.set(.345+.15*kick-.12*reply+.12*relax-.17*palm-.098*shield,
      b.y+1.026+.14*kick+.23*reply+.17*palm+.323*shield,.27+.111*kick+.077*shield)
      .lerp(rim,grip);
    turn.setFromAxisAngle(roll,1.04-.74*reply-.55*kick-1.42*palm-2.37*shield)
      .multiply(tilt.setFromAxisAngle(up,.81*palm-.52*shield)).slerp(glass.quaternion,grip);
    b.front(pos,turn);

    // Wrist behind a flat palm. Follow the coat through the shove.
    pos.set(-.33-.05*kick+.181*guard,a.y+.85+.085*pull+.477*guard,-.17+.16*guard)
      .lerp(b.shoulder(),press);
    turn.setFromAxisAngle(roll,-2.61+2.32*guard).slerp(b.coat(),press);
    a.back(pos,turn);

    placeCup(t,paper.position,paper.quaternion);
    b.back(paper.position,paper.quaternion);
  };
}
