// Dimensions in metres. In the frame of a person in the room, +X is
// right, +Z is towards the viewer. Keep the transom above the moving leaf.
const gasket=0x293339, metal=0xd4d8d6;
function mount(items,origin) {
  const {x,y,z,yaw}=origin, c=Math.cos(yaw), s=Math.sin(yaw);
  return (u,v,t,w,h,d,col,style='paint',roll=0)=>{
    items.push({x:x+c*u+s*t,y:y+v,z:z-s*u+c*t,yaw,hx:w/2,hy:h/2,hz:d/2,col,style,roll});
  };
}

export function fittings(w,items) {
  const put=mount(items,w);
  const {hx:x,hy:y}=w.pane, {trim,lining,office,hinge,middle,height}=w;
  const depth=w.depth;
  const W=2*x, H=2*y;
  // Stepped returns, drip edge, inner sill and a continuous weather seal.
  for (const sign of [-1,1]) {
    put(sign*(x-.024),0,.032,.048,H,.075,trim,'enamel');
    put(0,sign*(y-.025),.032,W-.096,.05,.075,trim,'enamel');
    put(sign*(x-.051),0,.07,.009,H-.1,.012,gasket);
    put(sign*(x-.007),0,(depth+.072)/2,.016,H,depth-.072,lining);
  }
  put(0,-y+.011,depth/2+.055,W,.033,depth+.024,lining,'enamel');
  put(0,-y-.01,depth+.062,W,.029,.021,trim);
  put(0,0,.026,.057,H-.1,.088,trim,'enamel');
  if (w.pane.plain) {
    put(0,y-.08,.035,W-.098,.068,.075,trim,'enamel');
  } else {
    put(0,.36*y,.035,W-.098,.052,.079,trim,'enamel');
    put(0,.36*y-.024,.077,W-.108,.01,.01,gasket);
  }
  // Fixed left light and paired hinge barrels on the jamb.
  put(-.052,middle,.065,.044,height,.051,trim);
  for (const sign of [-1,1]) {
    put(-x/2,middle+sign*(height/2-.021),.061,x-.102,.042,.049,trim);
    put(hinge,middle+sign*(height/2-.113),.108,.028,.118,.028,metal,'round');
  }

  // Tubular roller, splined end caps and a weighted loop on the fixed side.
  const rail=y-.041, at=depth-.034;
  put(0,rail,at,W-.076,.078,.078,lining,'bar');
  put(0,rail+.019,at+.034,W-.081,.057,.032,office?0xb7c1c1:lining,'enamel');
  for(const sign of [-1,1]) put(sign*(x-.031),rail,at,.036,.094,.1,trim);
  const pull=-x+.061, len=Math.min(1.13,H*.64);
  for (const u of [pull-.011,pull+.011]) put(u,rail-len/2,at+.04,.005,len,.005,metal);
  put(pull,rail-len,at+.04,.033,.081,.021,trim,'enamel');
  put(pull,rail-len+.026,at+.053,.023,.013,.008,metal);
  return items;
}

export function pose(w) {
  const {pane,hinge,span,middle,height}=w;
  const theta=w.angle;
  const u=hinge-Math.cos(theta)*span/2, z=.065+Math.sin(theta)*span/2;
  const leaf=w.leaf;
  leaf.x=pane.x+w.c*u+w.s*z;
  leaf.z=pane.z-w.s*u+w.c*z;
  leaf.y=pane.y+middle;
  leaf.yaw=w.yaw+theta;
  leaf.hx=span/2;
  leaf.hy=height/2;
  leaf.hz=.021;
  return leaf;
}

export function movingParts(w,items) {
  const {hx:x,hy:y}=w.pane, {trim,span,height,travel}=w;
  const leaf=pose(w), put=mount(items,leaf);
  for (const side of [-1,1]) {
    put(side*(span/2-.026),0,0,.052,height,.063,trim,'enamel');
    put(0,side*(height/2-.025),0,span-.104,.05,.063,trim,'enamel');
    put(side*(span/2-.054),0,.027,.009,height-.096,.011,gasket);
    put(0,side*(height/2-.052),.027,span-.102,.009,.011,gasket);
  }
  if (w.angle>0 && !(w.pane.openMask & w.bit))
    put(0,0,0,span-.111,height-.106,.006,0xa7c8d6,'glass');
  // The lever unlocks before the sash moves. Its base and grip travel
  // with the leaf, not with the surrounding frame.
  const lock=-span/2+.028, turn=Math.min(1,travel*5)*Math.PI/2;
  put(lock,0,.042,.039,.155,.023,gasket);
  put(lock,0,.054,.032,.143,.009,metal,'brushed');
  put(lock,.032,.082,.026,.026,.063,metal,'spindle');
  put(lock+.056*Math.sin(turn),.032-.056*Math.cos(turn),.114,.024,.136,.026,metal,'round',turn);

  if (w.drop<=.001) return;
  const fixed=mount(items,w);
  const length=(2*y-.119)*w.drop, hem=y-.062-length, t=w.depth-.037;
  fixed(0,hem+length/2,t,2*x-.17,length,.009,w.cloth,'roller');
  fixed(0,hem+.016,t+.006,2*x-.17,.028,.012,w.cloth);
  fixed(0,hem,t,2*x-.151,.023,.024,w.office?metal:trim,'enamel');
}
