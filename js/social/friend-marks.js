export const FRIEND = '#80ffce';
const INK = '#061a23';
const TAU = Math.PI * 2;
const star = Array.from({length:10}, (_,i) => {
  const size = i%2 ? .33 : .76;
  return [size*Math.sin(i*Math.PI/5), -size*Math.cos(i*Math.PI/5)];
});

// A dark outer keyline, a light ring and a star remain distinct even in
// grayscale, with the same silhouette on a bright roof and on dark asphalt.
export function friendPin(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = g.strokeStyle = INK;
  g.fill();
  g.lineWidth = r*.52;
  g.stroke();
  g.strokeStyle = FRIEND;
  g.lineWidth = r*.21;
  g.stroke();
  g.beginPath();
  for (const [dx,dy] of star) g.lineTo(x+dx*r, y+dy*r);
  g.closePath();
  g.fillStyle = FRIEND;
  g.fill();
}

function clear(used, x, y, w, h) {
  return !used.some(b => Math.abs(x-b.x) < w+b.w && Math.abs(y-b.y) < h+b.h);
}

// Relative to the centre of the disc. Reserve the navigation symbols even
// when the destination follows this very player. No ghost samples enter here.
export function friendLayout(points, T, R, a, wp, dpr, measure) {
  const r = Math.max(6*dpr, a*.77), limit = R-r*1.35;
  const used = [{x:0,y:0,w:a*1.25,h:a*1.25},
    {x:T.s*(R-a), y:-T.c*(R-a), w:a, h:a}];
  if (wp) {
    const dx = wp.x - T.ox, dz = wp.z - T.oz;
    const x = T.k*(dx*T.c - dz*T.s), y = T.k*(dx*T.s + dz*T.c);
    const d = Math.hypot(x,y);
    const rim = R-a*((x*T.s-y*T.c) > d*.97 ? 2.65 : 1.05);
    if (d) used.push({x:x*rim/d,y:y*rim/d,w:a,h:a});
    if (d < rim-a*1.2) used.push({x,y,w:a,h:a});
  }
  for (const p of points) {
    const angle = Math.atan2(p.y,p.x);
    const distance = Math.min(limit, Math.max(r+a*1.35,Math.hypot(p.x,p.y)));
    // Shift only for an overlap, alternating sides around the true bearing.
    for (let i=0; i<17; i++) {
      const t = angle + (i%2 ? -1 : 1)*Math.ceil(i/2)*r*2.35/distance;
      p.mx = distance*Math.cos(t);
      p.my = distance*Math.sin(t);
      if (clear(used,p.mx,p.my,r,r)) break;
    }
    used.push({x:p.mx,y:p.my,w:r*1.2,h:r*1.2});
  }
  const h = Math.max(7*dpr,a*.74);
  for (const p of points) {
    const w = Math.min(R*.53, measure(p.name)/2+4*dpr);
    for (let i=0; i<10; i++) {
      const y = p.my + (i%2 ? 1 : -1)*(r*1.3+h+Math.floor(i/2)*2.1*h);
      const edge = Math.sqrt(Math.max(0,(R-2*dpr)**2 - (Math.abs(y)+h)**2))-w;
      if (edge < 0) continue;
      const x = Math.max(-edge,Math.min(edge,p.mx));
      if (!clear(used,x,y,w,h)) continue;
      p.label = {x,y,w,h};
      used.push(p.label);
      break;
    }
  }
  return r;
}

export function drawDiscFriends(g, points, T, R, a, wp, dpr, pin = friendPin) {
  g.save();
  g.translate(T.cx,T.cy);
  g.font = 'bold ' + Math.max(10*dpr,a) + 'px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const r = friendLayout(points,T,R,a,wp,dpr,name=>g.measureText(name).width);
  for (const p of points) {
    if (Math.hypot(p.mx-p.x,p.my-p.y)>r && Math.hypot(p.x,p.y)<R-r) {
      g.beginPath();
      g.moveTo(p.x,p.y);
      g.lineTo(p.mx,p.my);
      g.strokeStyle = FRIEND;
      g.lineWidth = dpr;
      g.stroke();
    }
  }
  for (const p of points) {
    pin(g,p.mx,p.my,r);
    if (!p.label) continue;
    const {x,y,w,h} = p.label;
    g.beginPath();
    g.roundRect(x-w,y-h,w*2,h*2,h*.6);
    g.fillStyle = INK;
    g.fill();
    g.fillStyle = FRIEND;
    g.fillText(p.name,x,y,w*2-5*dpr);
  }
  g.restore();
}
