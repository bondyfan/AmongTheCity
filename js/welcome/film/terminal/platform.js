import { Matrix4, Vector3 } from 'three';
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
    rod(0x909ca4,x-.027,.043,0, x+.027,.043,0,.019);
    rails.rod(0xced2d4,x*.55,.421,0, x*.55,.872,0,.012);
    rod(shell,x,.113,0, x,.591,0,.074);
  }
  panel(shell, 0,.356,0, .35,.541,.211);
  panel(ink, 0,.367,0, .428,.025,.22);
  panel(0x46363a,.105,.367,.115,.049,.037,.014);
  for (let i=-2;i<=2;i++) panel(0xea8d39, .061*i,.354,.105,.023,.47,.018);
  rails.panel(ink, 0,.871,0,.206,.037,.039);
  rails.panel(0xffede0, -.076,.812,.021,.063,.1,.014);
  rails.finish();
  finish();
  return { bag, handle, shadow:kit.contact(parent,.6,.35) };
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
    const {panel,rod,finish} = kit.batch(parent);
    for (let x=17;x<39;x++) {
      const z = -133.78+.019*(x-21);
      const y = level(x,z);
      panel(x%3 ? 0x9d978c : 0x928e87,x,y-.109,z+.19,.999,.223,.956);
      panel(0xccc6b5,x,y-.105,z+.706,.997,.223,.098);
      panel(0x635f56,x,y-.057,z+.759,.991,.033,.011);
      // Cast tactile ribs, a worn edge and pairs of inset reflectors.
      for (let i=0;i<8;i++) panel(0xe4c877,x-.4375+.125*i,y+.006,z+.426,.035,.01,.247);
      for (const s of [-1,1]) rod(0xffdf9a,x+s*.38,y-.047,z+.758,x+s*.38,y-.047,z+.77,.019);
    }
    finish();
  }
  return level;
}

export function platform(parent, bus, kit, own, ground, mobile, terrain, sweep) {
  const level = boardingEdge(parent,kit,ground,terrain);
  let serial = 0;
  const person = (p,id,far=false) => traveller(p,id,serial++,far,own);
  const driver = person(bus.body,'m08',mobile);
  driver.root.position.set(-.6,0,-4.32);
  const rider = person(bus.body,'f03',true);
  rider.root.position.set(.76,0,-1.62);
  const exiting = person(parent,'m16',mobile);
  const guest = person(parent,'f17');
  const companion = person(parent,'m05',mobile);
  const passer = person(parent,'f01');
  const { bag, handle, shadow } = suitcase(kit,guest.root);
  const extras = mobile ? [] : [person(parent,'m04',true),person(parent,'f09',true)];
  for (const {root} of [guest,companion,passer,exiting,...extras]) kit.contact(root,1.05,.82);
  const cabin = new Matrix4(), exit = new Vector3(), entry = new Vector3();

  function stand(p,x,z,heading,y=level(x,z)) {
    p.root.position.set(x,y,z);
    p.root.rotation.y = heading;
  }
  return (t,brake) => {
    driver.sit(t,true,brake);
    rider.sit(t,false,brake);
    // Sample the actual deck after pitch, suspension and kneeling. Work in
    // the island's frame so the passenger stays upright after stepping off.
    bus.axle.updateMatrix();
    bus.body.updateMatrix();
    cabin.multiplyMatrices(bus.axle.matrix,bus.body.matrix);
    const off = ease(3.21,5.77,t);
    const across = .35+3.94*off;
    exit.set(across,.34,exitX-stopX).applyMatrix4(cabin);
    const landing = level(exit.x,Math.min(exit.z,laneZ-1.6));
    const down = d => exit.y+(landing-exit.y)*ease(1.21,1.58,across+d);
    const exitY = down(0);
    stand(exiting,exit.x,exit.z,-.0053,exitY);
    exiting.walk(t,off*3.94,Math.sqrt(Math.sin(off*Math.PI)),.34*Math.sin(2*t),-.067,
      d=>down(d)-exitY);
    exiting.J.torso.rotation.z -= .085*brake;
    const hold = 1-ease(3.12,3.8,t);
    exiting.J.armR.rotation.x += 1.12*hold;
    exiting.J.armR.rotation.z += .51*hold;
    exiting.J.elbowR.rotation.x += .46*hold;
    exiting.update(.29);

    // Keep the boarding actors behind the opaque body once the camera
    // passes the nose. The departing coach takes the traveller with it.
    if (sweep) {
      guest.root.visible = t < 6.95;
      exiting.root.visible = t < 6.95;
    }
    // She pulls the roller to the kerb, checks the board, then steps up.
    const approach = ease(.46,2.52,t), board = ease(2.94,4.81,t);
    const move = Math.sin(Math.PI*approach)+Math.sin(Math.PI*board);
    const x = boardX+.052+.095*board;
    const z = -134.18-.96*(1-approach)+2.21*board;
    entry.set(1.21,.34,boardX-stopX).applyMatrix4(cabin);
    const curb = level(x,Math.min(z,-133.2));
    const up = d => curb+(entry.y-curb)*ease(entry.z-.32,entry.z,z+d);
    const guestY = up(0);
    stand(guest,x,z,Math.PI,guestY);
    guest.walk(t,.96*approach+2.21*board,move, -.58*(1-ease(1.37,2.7,t)),
      .19*(1-approach)-.21*Math.sin(board*Math.PI),d=>up(d)-guestY);
    guest.J.armR.rotation.set(-.22-.19*move,0,.31-.14*board);
    guest.J.elbowR.rotation.x = .18;
    guest.update(.67);
    // Keep the handle in her palm and the wheels on the pavement through
    // each stride. The telescoping rails follow the rise of her shoulder.
    const hand = guest.palm(bag.position);
    const tilt = .105+.318*move;
    const trail = hand.z+hand.y*Math.tan(tilt);
    const sill = z-trail-entry.z;
    const bump = .041*Math.sin(Math.PI*ease(-.34,.08,sill));
    const wheelY = up(-trail)-guestY;
    const base = wheelY+bump+.043*(1-Math.cos(tilt));
    const reach = hand.y-base;
    bag.rotation.x = -tilt;
    handle.position.y = reach/Math.cos(tilt)-.871;
    hand.z += reach*Math.tan(tilt);
    hand.y = base;
    shadow.position.set(hand.x,wheelY+.013,hand.z);

    const join = ease(.15,2.02,t), follow = ease(2.16,4.74,t);
    const queueX = sweep ? 26.75 : 27.18;
    stand(companion,queueX-.93*join-1.94*follow,-136.85+1.92*join+1.34*follow,2.84-.58*follow);
    companion.walk(t,2.13*join+2.36*follow,Math.sin(Math.PI*join)+Math.sin(Math.PI*follow),
      .25*Math.cos(1.7*t),.036);
    // A wave as the driver pulls level.
    const wave = ease(.95,1.76,t)-ease(2.38,3.14,t);
    companion.J.armL.rotation.set(.95*wave,0,-.16-wave*(.85+.17*Math.sin(12*t)));
    companion.J.elbowL.rotation.x = .25+1.93*wave;
    companion.update(.21);

    const walk = 1.31*t;
    stand(passer,(sweep ? 1.5 : 13.07)+walk,-133.57-1.42*ease(4.09,5.51,t),-Math.PI/2);
    passer.walk(t,walk,1,-.44*ease(2.2,3.55,t),-.05);
    passer.update(.24);
    extras.forEach((p,i)=>{
      const m = (1.29-.22*i)*t;
      stand(p,(sweep ? 39.3 : 32.6)+i*1.39-m,-134.69-1.54*i,Math.PI/2);
      p.walk(t,m,1,(i ? .4 : -.31)*Math.sin(t*1.72),-.042);
      p.update(.35);
    });
  };
}
