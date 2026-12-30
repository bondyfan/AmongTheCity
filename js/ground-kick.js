import { solveLeg } from './gait.js';
import { MOVES } from './fightmoves.js';

// Authored in seconds. Load the left foot, fold the right knee, carry the
// sole ABOVE the contact, drive down, absorb, then fold and step back.
//                  hips (left, down, forward)   ankle (reach, lift, pitch)  trunk lean, twist, arms L/R
const stomp = [
  [0,                 .00, .038, .00,             -.20, .00,  .00,           .08, .10, .45, .26],
  [.085,              .07, .081, .03,             -.14, .04, -.27,           .18, .16, .30, .51],
  [.18,               .11, .047, .07,              .26, .31, -.46,           .04, .08, .53, .28],
  [.235,              .12, .028, .10,              .69, .42, -.13,          -.05,-.10, .83,-.12],
  [.28,               .10, .043, .14,              .92, .27,  .12,           .01,-.21, .94,-.30],
  [MOVES.kick.open,   .07, .098, .18,             1.00, .00,  .06,           .22,-.28, .81,-.44],
  [.39,               .07, .114, .19,             1.00,-.02,  .00,           .29,-.26, .66,-.39],
  [.48,               .10, .071, .12,              .74, .19, -.19,           .15,-.04, .54,-.05],
  [.585,              .08, .046, .05,              .15, .16, -.34,           .05, .13, .39, .29],
  [.675,              .04, .066, .02,             -.21, .01, -.08,           .13, .17, .39, .44],
  [MOVES.kick.end,    .00, .042, .00,             -.25, .00,  .00,           .08, .13, .45, .28],
];
// Tuck the heel under the knee and lean back. The sole meets the near
// side of the dog on the way OUT, then drives through as it moves away.
const push = [
  [0,                    .00, .038, .00,          -.20, .00,  .00,           .08, .10, .45, .26],
  [.065,                 .06, .070,-.02,          -.26, .04, -.13,           .11, .16, .37, .49],
  [.145,                 .11, .042, .00,           .02, .26,  .06,          -.03, .14, .51, .40],
  [.195,                 .12, .031, .00,           .33, .19,  .65,          -.13, .04, .74, .19],
  [.235,                 .11, .035, .02,           .62, .09,  .92,          -.22,-.09, .84, .00],
  [MOVES.pushKick.open,  .09, .052, .05,          1.00, .00, 1.07,          -.28,-.20, .82,-.21],
  [.355,                 .07, .071, .12,          1.40,-.075, .97,          -.32,-.32, .76,-.44],
  [.436,                 .08, .068, .16,          1.88,-.18,  .79,          -.27,-.28, .74,-.33],
  [.510,                 .11, .034, .04,           .33, .10,  .17,          -.04, .05, .49, .24],
  [.577,                 .05, .068, .00,          -.23, .02, -.14,           .11, .16, .34, .48],
  [MOVES.pushKick.end,   .00, .042, .00,          -.25, .00,  .00,           .08, .13, .45, .28],
];
// Front kick against a rigid panel. Lift the knee, snap the heel out with
// the toes up, then recoil immediately. Advance is a fraction of hip travel.
const panel = [
  [0,                   .00, .038, .00,          -.20, .00,  .00,           .08, .10, .45, .26],
  [.075,                .08, .085, .42,          -.26, .05, -.13,           .10, .16, .32, .55],
  [.165,                .13, .050, .82,           .03, .32,  .11,          -.08, .12, .57, .41],
  [.225,                .14, .042, .87,           .32, .20,  .82,          -.19, .02, .87, .12],
  [.265,                .12, .047, .94,           .73, .04, 1.29,          -.28,-.15, .95,-.22],
  [MOVES.carKick.open,  .10, .055,1.00,          1.00, .00, 1.49,          -.33,-.28, .90,-.41],
  [.350,                .11, .073, .93,           .91, .03, 1.34,          -.29,-.23, .79,-.26],
  [.445,                .13, .051, .84,           .16, .28,  .54,          -.09, .09, .54, .24],
  [.565,                .06, .072, .36,          -.23, .03, -.10,           .11, .17, .36, .51],
  [MOVES.carKick.end,   .00, .042, .00,          -.25, .00,  .00,           .08, .13, .45, .28],
];
const frame = new Float64Array(stomp[0].length);
const roll = { x:0, y:0, z:1 }, yaw = { x:0, y:1, z:0 };

// Cubic interpolation with flat tangents at direction changes, so the sole
// never overshoots its marks, even with unevenly spaced keys.
function sample(keys,t) {
  let i = 0;
  while (keys[i+1][0] < t) i++;
  const a = keys[i], b = keys[i+1], p = keys[i-1] ?? a, q = keys[i+2] ?? b;
  const span = b[0]-a[0], k = (t-a[0])/span;
  for (let n=1; n<frame.length; n++) {
    const d = b[n]-a[n];
    const m = d*(a[n]-p[n]) > 0 ? (b[n]-p[n])*span/(b[0]-p[0]) : 0;
    const v = d*(q[n]-b[n]) > 0 ? (q[n]-a[n])*span/(q[0]-a[0]) : 0;
    frame[n] = a[n] + d*k*k*(3-2*k) + k*(1-k)*((1-k)*m-k*v);
  }
  return frame;
}

function plant(hip,knee,ankle,forward,down,side,pitch) {
  hip.rotation.set(0,0,0);
  // Steer the raised leg from the hip. Rolling a nearly horizontal leg
  // about the forward axis would turn the sole sideways at the apex.
  const lean = Math.atan2(side, Math.max(.42,down));
  const across = side*Math.cos(lean) - down*Math.sin(lean);
  const turn = Math.atan2(across,Math.max(.14,forward));
  solveLeg(hip,knee,ankle,forward/Math.cos(turn),down*Math.cos(lean)+side*Math.sin(lean),
    pitch,-knee.position.y,-ankle.position.y,0);
  hip.rotateOnWorldAxis(yaw,-turn);
  hip.rotateOnWorldAxis(roll,lean);
}

export function poseGroundKick(j, t01, foot, move = MOVES.kick) {
  const pushing = move.key === 'pushKick', car = move.key === 'carKick';
  const [,left,drop,drive,reach,lift,pitch,lean,twist,armL,armR] =
    sample(car ? panel : pushing ? push : stomp,t01*move.end);
  const scale = j.group.scale.y || 1;
  const hip = j.legR.position.y, wide = j.legR.position.x;
  const ankle = hip + j.kneeR.position.y + j.footR.position.y;
  const weight = Math.max(0,Math.min(1,reach));
  const side = Math.max(-.135,Math.min(.24,(foot?.side ?? .06)/scale));
  let advance = drive, up, extension;
  if (car) {
    const forward = (foot?.forward ?? .72)/scale - .098;
    const height = foot ? foot.height/scale : hip-.22;
    // At close range take the hips back so the rising knee clears the door.
    advance = drive*Math.max(-.22,Math.min(.16,forward-.62));
    extension = forward*reach + Math.min(0,advance)*(1-weight);
    up = ankle + lift + (height-.06-ankle)*weight;
  } else {
    const height = (foot?.height ?? (pushing ? .35 : .24))/scale;
    const forward = Math.min(.82,(foot?.forward ?? (pushing ? .55 : .66))/scale - .098);
    const raised = pushing ? (height-.065)*Math.min(1,weight*3) : height*weight;
    up = Math.min(hip-drop-.10, ankle+Math.max(0,raised+lift));
    // A wall or a tight lead can stop the dog short. Let the heel stop with it.
    const follow = Math.max(0,reach-1)*Math.min(.69,.98-forward);
    extension = forward*Math.min(1,reach) + Math.min(follow, ((foot?.recoil?.travel ?? Infinity)+.03)/scale);
  }
  j.body.position.set(-left,-drop,-advance);
  plant(j.legL,j.kneeL,j.footL,.09-advance,hip-drop-ankle,left-.042,0);
  plant(j.legR,j.kneeR,j.footR,extension-advance,hip-drop-up,
    left+.04+(side-wide-.04)*weight,pitch);
  j.pelvis.rotation.set(0,0,0);
  j.torso.rotation.set(-lean,twist*.4,left*.74);
  j.chest.rotation.set(-.05,twist*.6,0);
  j.head.rotation.set(-.34+lean*.55,-twist,0);
  j.armL.rotation.set(armL,0,-.17);
  j.armR.rotation.set(armR,0,.17+weight*.18);
  j.elbowL.rotation.x = 1.69-.62*weight;
  j.elbowR.rotation.x = 1.74-.94*weight;
}
