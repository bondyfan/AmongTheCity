import { syllables, voiceToMouth } from '../../../characters/mouth.js';
import { SHELTER } from './route.js';

const clamp = (x,limit) => Math.max(-limit,Math.min(limit,x));
const ease = (rate,dt) => 1-Math.exp(-rate*dt);
const warn = new Set(['close','far','lights','engine']);
const point = new Set(['bmw','roundabout','left','right','hide','hall']);

// Local -Z is forward, positive yaw is left. Stop following a target at
// the edge of the windscreen instead of turning backwards in the seat.
function bearing(van,target,c,s) {
  const x=target.x-van.x, z=target.z-van.z;
  return clamp(Math.atan2(z*s-x*c,Math.max(3,-x*s-z*c)),.65);
}

export function seatedKuba(ctx,van,body) {
  let age=0, take, speech=0, look=0, glance=0, glanceYaw=0, nextGlance=5;
  let yaw=0, twist=0, lean=0, sway=0, pitch=0, gesture=0;
  return function pose(dt,phase,truck,patrol,line) {
    const actor=body._cit;
    if (!actor || body.inCar!==van || van.seats?.[1]!==body || body.seat!==1 ||
        body.boarding || body.exiting || body.doorAnim || body.ragdoll) return;
    if (line!==take) { take=line; speech=0; }
    age+=dt;
    speech+=dt;
    const id=line?.id;
    const talking=line && !line.driver;
    const intensity=talking ? line.clip?.intensity?.() : 0;
    const mouth=intensity==null ? syllables(speech) : voiceToMouth(intensity);
    actor.mouth?.(id==='still' ? mouth*.46 : mouth);

    const c=Math.cos(van.heading), s=Math.sin(van.heading);
    const driving=ctx.game.car===van;
    const quiet=phase==='patrol';
    const road=bearing(van,truck,c,s);
    // Briefly return a look across the cab. The chase camera and the
    // parked cutaways do not represent the driver's line of sight.
    const eye=ctx.camera?.matrixWorld?.elements;
    const across=driving && van.mesh.userData.cabin && eye && eye[10]*s-eye[8]*c>.78 &&
      Math.hypot(eye[12]-van.x,eye[14]-van.z)<2;
    look=across ? look+dt : 0;
    if (age>=nextGlance && !line && !quiet && driving) {
      glance=age+1.15;
      glanceYaw=Math.sin(age*.52)>0 ? .81 : -.58;
      nextGlance=age+7.6+2*Math.sin(age*.4);
    }

    let target=road, down=0, reach=0;
    if (quiet) {
      // Stay low, hands still. Follow the passing car with a small turn.
      target=patrol ? .52*bearing(van,patrol,c,s) : 0;
      down=.09;
    } else if (!driving) {
      target=bearing(van,ctx.player.pos,c,s);
    } else if (phase==='hide') {
      target=bearing(van,SHELTER,c,s);
    } else if (line?.driver || id==='win' || id==='follow' || warn.has(id)) {
      target=1.13;
    } else if (id==='teri') {
      target=.24;
      down=speech<2.6 ? .34 : .13;
    } else if (id==='left' || id==='right') {
      target=id==='left' ? .64 : -.64;
    } else if (id==='scratch' || id==='service' || id==='return' || id==='bmw') {
      // Identify the car first, then share the news with the driver.
      if ((id==='bmw' && speech>2.9) || (id==='scratch' && speech>2) ||
          ((id==='service' || id==='return') && speech<2.1)) target=1.05;
    } else if (!line && look>.28 && look<1.9) target=1.16;
    else if (!line && age<glance) target=glanceYaw;

    if (!quiet && talking && point.has(id) && speech<1.6) reach=.85;
    else if (!quiet && talking && speech<1.2) reach=warn.has(id) ? .65 : .32;

    const turn=clamp((van.yaw||0)*(van.speed||0)/8,1);
    const brake=clamp(-(van._acc||0)/8,1);
    const breath=Math.sin(age*1.72)+.32*Math.sin(age*2.35);
    const nod=talking && !quiet ? .048*Math.sin(speech*5.7)*mouth : 0;
    const attention=quiet ? .15 : 1;
    yaw+=(target-yaw)*ease(7,dt);
    twist+=(yaw*.21-twist)*ease(4,dt);
    pitch+=(down+nod-pitch)*ease(7,dt);
    lean+=((quiet ? .16 : .04*reach+.055*brake+.025*Math.sin(age*.81))-lean)*ease(5,dt);
    sway+=(attention*(.036*target-.05*turn+.018*Math.sin(age*.7))-sway)*ease(4,dt);
    gesture+=(reach-gesture)*ease(5,dt);

    // The driver's extended pedal pose puts m06's shoes through the
    // firewall. Fold the shins under the knees in the van's footwell.
    actor.sitPose(1,1);
    const p=actor.parts;
    p.legL.rotation.set(1.72,0,-.045);
    p.legR.rotation.set(1.73,0,.045);
    p.kneeL.rotation.x=-1.575;
    p.kneeR.rotation.x=-1.56;
    p.footL.rotation.x=-.1;
    p.footR.rotation.x=-.13;
    p.torso.rotation.set(.075-lean,0,sway);
    p.chest.rotation.x+=.011*breath*attention;
    p.chest.rotation.y=twist;
    p.head.rotation.set(lean*.53-.09-pitch-.17*Math.max(0,yaw-.48)+.016*breath*attention,
      yaw-twist+.027*Math.sin(age*1.6)*attention,-sway*.56);
    // Let the hands turn palm down over the thighs. The inside hand
    // opens and lifts for emphasis, clear of the steering wheel.
    p.armL.rotation.set(.25+.35*gesture,-.22+.16*gesture-twist*.6,.08);
    p.armR.rotation.set(.22+.01*breath*attention,.22-twist*.6,-.08);
    p.elbowL.rotation.set(1.18+lean+.29*gesture,-1.06+gesture,0);
    p.elbowR.rotation.set(1.225+lean+.018*Math.sin(age*.91)*attention,1.08,0);
    actor.fist?.(.26-.16*gesture);
  };
}
