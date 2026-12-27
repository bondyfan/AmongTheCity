export const dark=0x28272a, cream=0xf6ebd6, chrome=0xc9ccca, oak=0xa5703e;
const spines=[0x963824,0xd3be96,0x32716f,0x443446,0x99553c,0x324865,0xbf8737];

export function plant(put,x,y,z,k=1) {
  put(x,y+.083*k,z,.175*k,.166*k,.175*k,0xad603a,'round');
  put(x,y+.157*k,z,.19*k,.034*k,.19*k,0xc17a52,'round');
  put(x,y+.177*k,z,.158*k,.01*k,.158*k,0x402c20,'round');
  for (let i=0;i<9;i++) {
    const a=2.4*i, t=.28+i*.115, r=Math.sin(t)*.155*k;
    put(x+r*Math.sin(a),y+k*(.175+Math.cos(t)*.15),z+r*Math.cos(a),
      .079*k,.335*k,.038*k,[0x557c3d,0x395e37,0x86a84d][i%3],'leaf',a,-t);
  }
}

export function tea(put,x,y,z,col) {
  put(x,y+.053,z,.096,.106,.096,col,'round');
  put(x,y+.107,z,.079,.005,.079,0x542a15,'round');
  put(x+.071,y+.058,z,.013,.067,.013,col);
  for (const a of [.028,.089]) put(x+.057,y+a,z,.032,.012,.013,col);
}

export function books(put,x,y,z,count,seed) {
  for (let i=0;i<count;i++) {
    const h=.172+((seed+3*i)%9)*.009;
    put(x+i*.042,y+h/2,z,.039,h,.155,spines[(i+seed)%7]);
    if (i%2) put(x+i*.042,y+h-.056,z+.079,.033,.011,.008,cream);
  }
}

export function tap(put,x,y,z) {
  put(x,y+.12,z,.038,.24,.038,chrome,'round');
  put(x,y+.24,z+.071,.032,.032,.175,chrome,'spindle');
  put(x,y+.223,z+.145,.038,.054,.038,chrome,'round');
  put(x+.046,y+.078,z,.101,.015,.025,chrome,'brushed');
}

export function lamp(put,x,y,z,s) {
  put(x,y+.017,z,.19,.034,.19,s.trim,'round');
  put(x,y+.162,z,.023,.31,.023,chrome,'round');
  put(x,y+.338,z,.25,.19,.25,s.linen,'round');
  put(x,y+.245,z,.251,.012,.251,s.trim,'round');
}
