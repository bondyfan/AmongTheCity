import { traveller } from './traveller.js';
import { group, ease } from './parts.js';
import { boardX, exitX, laneZ, stopX } from './bus.js';

function suitcase(kit, parent) {
  const bag = group(parent,'terminal-suitcase');
  const handle = group(bag,'terminal-handle');
  const { panel, rod, finish } = kit.batch(bag);
  const rails = kit.batch(handle);
  const ink=0x202c38, shell=0xd17223;
  for (const x of [-.143,.143]) {
    rod(ink,x-.025,.043,0, x+.025,.043,0,.043);
    rails.rod(0xced2d4,x*.55,.421,0, x*.55,.872,0,.012);
    rod(shell,x,.113,0, x,.591,0,.074);
  }
  panel(shell, 0,.356,0, .35,.541,.211);
  panel(ink, 0,.367,0, .428,.025,.22);
  for (let i=-2;i<=2;i++) panel(0xea8d39, .061*i,.354,.105,.023,.47,.018);
  rails.panel(ink, 0,.871,0,.206,.037,.039);
  rails.panel(0xffede0, -.076,.812,.021,.063,.1,.014);
  rails.finish();
  finish();
  return { bag, handle };
}

// The island in pardubice-forecourt.js is an independent paving mesh,
// 18.5 cm above terrain. heightAt alone returns the surface underneath.
function boardingEdge(parent,kit,ground,terrain) {
  const floor = (x,z) => terrain?.heightAt?.(x,z)+.185;
  const level = (x,z) => {
    const surface = ground(x,z), island = floor(x,z);
    return Number.isFinite(island) ? Math.max(surface,island) : surface;
  };
  if (terrain?.heightAt) {
    const {panel,finish} = kit.batch(parent);
    for (let x=17;x<39;x++) {
      const z = -133.78+.019*(x-21);
      const y = level(x,z);
      panel(0x9d978c,x,y-.109,z+.19,.999,.223,.956);
      panel(0xccc6b5,x,y-.105,z+.706,.997,.223,.098);
    }
    finish();
  }
  return level;
}

export function platform(parent, bus, kit, own, ground, mobile, terrain) {
  const level = boardingEdge(parent,kit,ground,terrain);
  let serial = 0;
  const person = (p,id,far=false) => traveller(p,id,serial++,far,own);
  const driver = person(bus.body,'m08',mobile);
  driver.root.position.set(-.6,0,-4.32);
  const rider = person(bus.body,'f03',true);
  rider.root.position.set(.76,0,-1.62);
  const exiting = person(bus.body,'m16',mobile);
  const guest = person(parent,'f17');
  const companion = person(parent,'m05',mobile);
  const passer = person(parent,'f01');
  const { bag, handle } = suitcase(kit,guest.root);
  const extras = mobile ? [] : [person(parent,'m04',true),person(parent,'f09',true)];
  for (const {root} of [guest,companion,passer,...extras]) kit.contact(root,1.05,.82);

  function stand(p,x,z,heading,y=level(x,z)) {
    p.root.position.set(x,y,z);
    p.root.rotation.y = heading;
  }
  return t => {
    driver.sit(t,true);
    rider.sit(t,false);
    // The standing passenger stays in bus space for the entire shot. This
    // also makes a seek across the moment his feet hit the street reversible.
    const off = ease(3.21,5.77,t);
    const stepDown = ease(3.82,4.35,t);
    const pavement = level(exitX,laneZ-2.1)-ground(exitX,laneZ);
    exiting.root.position.set(.35+3.94*off,.34+stepDown*(pavement-.221),exitX-stopX);
    exiting.root.rotation.y = -Math.PI/2;
    exiting.walk(t,off*3.94,Math.sin(off*Math.PI)**.5,.34*Math.sin(2*t),-.067);
    exiting.update(.29);

    // She pulls the roller to the kerb, checks the board, then steps up.
    const approach = ease(.46,2.52,t), board = ease(2.94,4.81,t);
    const move = Math.sin(Math.PI*approach)+Math.sin(Math.PI*board);
    const z = -134.18-.96*(1-approach)+2.21*board;
    const curb = level(boardX,Math.min(z,-133.2));
    const cabin = ground(boardX,laneZ)+.27;
    stand(guest,boardX+.052,z,Math.PI,curb+(cabin-curb)*ease(3.69,4.11,t));
    guest.walk(t,.96*approach+2.21*board,move, -.58*(1-ease(1.37,2.7,t)),.19*(1-approach));
    guest.J.armR.rotation.set(-.22-.19*move,0,.31);
    guest.J.elbowR.rotation.x = .18;
    guest.update(.67);
    // Keep the handle in her palm and the wheels on the pavement through
    // each stride. The telescoping rails follow the rise of her shoulder.
    const hand = guest.palm(bag.position);
    const tilt = .105+.318*move;
    bag.rotation.x = -tilt;
    handle.position.y = hand.y/Math.cos(tilt)-.871;
    hand.z += hand.y*Math.tan(tilt);
    hand.y = 0;

    const join = ease(.15,2.02,t), follow = ease(2.16,4.74,t);
    stand(companion,27.18-.93*join-1.94*follow,-136.85+1.92*join+1.34*follow,2.84-.58*follow);
    companion.walk(t,2.13*join+2.36*follow,Math.sin(Math.PI*join)+Math.sin(Math.PI*follow),
      .25*Math.cos(1.7*t),.036);
    // A wave as the driver pulls level.
    const wave = ease(.95,1.76,t)-ease(2.38,3.14,t);
    companion.J.armL.rotation.set(.95*wave,0,-.16-wave*(.85+.17*Math.sin(12*t)));
    companion.J.elbowL.rotation.x = .25+1.93*wave;
    companion.update(.21);

    const walk = 1.31*t;
    stand(passer,13.07+walk,-133.57-1.42*ease(4.09,5.51,t),-Math.PI/2);
    passer.walk(t,walk,1,-.44*ease(2.2,3.55,t),-.05);
    passer.update(.24);
    extras.forEach((p,i)=>{
      const m = (1.29-.22*i)*t;
      stand(p,32.6+i*.77-m,-134.69-.71*i,Math.PI/2);
      p.walk(t,m,1,(i ? .4 : -.31)*Math.sin(t*1.72),-.042);
      p.update(.35);
    });
  };
}
