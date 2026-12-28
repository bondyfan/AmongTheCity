// Bind all three links straight down. The pads have their own joints so
// the hock can load and extend without dragging the toes on the pavement.
export function makeLeg(skin, joint, root, front, side, mobile) {
  const { y, z } = root.position;
  const x = side * (front ? .047 : .055);
  const [a,b,c] = front ? [.086,.091,.036] : [.100,.103,.071];
  const name = (side < 0 ? 'Left ' : 'Right ') + (front ? 'fore' : 'hind');
  const upper = joint(name+'leg',x,y,z);
  const lower = joint(name+(front ? ' elbow' : ' knee'),x,y-a,z);
  const heel = joint(name+(front ? ' wrist' : ' hock'),x,y-a-b,z);
  const paw = joint(name+' paw',x,y-a-b-c,z);
  const w = front ? .032 : .043;
  const orange = 0xe7a15d, red = 0x984723, sock = 0xfcebd4;
  const top = upper.slot, mid = lower.slot, end = heel.slot, pad = paw.slot;
  // The wildlife mesh builder uses forward = -Z. Film coordinates face +Z.
  const row = (dy,r,d,color,bone,inset=1) => [x*inset,y-dy,-z,r,d,color,bone];
  skin.tube([
    row(-.049,w*.21,w*.48,orange,root.slot,.67),
    row(-.041,w*.57,w*.98,orange,root.slot,.80),
    row(-.032,w*.79,w*1.26,orange,[root.slot,top,.12],.89),
    row(-.022,w*.94,w*1.41,orange,[root.slot,top,.26],.94),
    row(0,w,w*1.48,red,[root.slot,top,.55]),
    row(.011,w,w*1.41,orange,[root.slot,top,.76]),
    row(a*.44,w*.95,w*1.28,orange,top),
    row(a*.57,w*.9,w*1.13,red,top),
    row(a*.67,w*.85,w*1.03,orange,top),
    row(a*.84,w*.74,w*.93,orange,top),
    row(a,w*.68,w*.88,orange,[top,mid,.5]),
    row(a+b*.16,w*.63,w*.74,orange,mid),
    row(a+b*.30,w*.61,w*.68,red,mid),
    row(a+b*.39,w*.59,w*.62,orange,mid),
    row(a+b*.56,.017,.021,orange,mid),
    row(a+b*.69,.016,.018,front ? sock : red,mid),
    row(a+b*.85,.015,.017,front ? sock : orange,mid),
    row(a+b,.016,.019,front ? sock : orange,[mid,end,.5]),
    row(a+b+c*.29,.015,.018,sock,end),
    row(a+b+c*.68,.014,.017,sock,end),
    row(a+b+c,.018,.018,sock,pad),
  ],mobile ? 10 : 16,true);
  const sole = paw.position.y;
  skin.oval(x,sole-.001,-z-.007,.021,.017,.027,sock,pad,mobile ? 10 : 14);
  skin.oval(x,sole-.016,-z-.006,.014,.003,.012,0x985854,pad);
  for (const toe of [-1.5,-.5,.5,1.5]) {
    const tip = z+.033-.004*Math.abs(toe);
    skin.oval(x+toe*.0105,sole-.008,-tip,.0076,.0105,.013,sock,pad);
    if (!mobile) skin.oval(x+toe*.0105,sole-.016,-tip,.004,.003,.006,0xab6460,pad);
  }
  return {front,side,root,upper,lower,heel,paw,a,b,c,x};
}

// Two-link inverse kinematics up to the wrist/hock. Use independent
// rotations in the sagittal plane, including during a backwards seek.
export function plant(leg, lift, stride, ankle, pitch) {
  const {front,side,root,upper,lower,heel,paw,a,b,c,x} = leg;
  const height = root.position.y, start = root.position.z;
  const toe = (front ? .113 : -.112) + side*.005 + stride;
  const sole = .019 + lift + .042*Math.sin(pitch);
  const down = height - sole - c*Math.cos(ankle);
  const reach = toe - c*Math.sin(ankle) - start;
  const distance = Math.max(.001,Math.hypot(down,reach));
  const angle = Math.atan2(reach,down);
  const bend = front ? -1 : 1;
  const cos = (a*a+distance*distance-b*b)/(2*a*distance);
  const thigh = angle + bend*Math.acos(Math.max(-1,Math.min(1,cos)));
  const kneeY = height - a*Math.cos(thigh), kneeZ = start + a*Math.sin(thigh);
  upper.position.set(x,height,start);
  upper.rotation.x = -thigh;
  lower.position.set(x,kneeY,kneeZ);
  heel.position.set(x,height-down,start+reach);
  const dy = kneeY - heel.position.y, dz = heel.position.z - kneeZ;
  lower.rotation.x = -Math.atan2(dz,dy);
  // Absorb a small amount of reach at full extension without moving a pad.
  lower.scale.y = Math.hypot(dy,dz)/b;
  heel.rotation.x = -ankle;
  paw.position.set(x,sole,toe);
  paw.rotation.x = pitch;
}
