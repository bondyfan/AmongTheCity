import { toDisc } from '../minimapchrome.js';

// Disc-relative coordinates in backing pixels. Separate coincident marks
// along the tangent, keeping the arrow itself pointed at the true bearing.
export function radarMarks(active,T,R,a,badge,waypoint) {
  const size=a*.58;
  const edge=R-a*1.05;
  const reserved=[{x:T.s*(R-badge*1.15),y:-T.c*(R-badge*1.15),size:badge}];
  if (waypoint) {
    const p=toDisc(T,waypoint.x-T.ox,waypoint.z-T.oz,{});
    const d=Math.hypot(p.x,p.y);
    if (d) {
      const rim=R-a*((p.x*T.s-p.y*T.c)>d*.97 ? 2.65 : 1.05);
      reserved.push({x:p.x*rim/d,y:p.y*rim/d,size:a});
      if (d<rim-a*1.2) reserved.push({...p,size:a*.8});
    }
  }
  return active.map(({personal,pose,live})=>{
    const dx=pose.x-T.ox, dz=pose.z-T.oz;
    const {x,y}=toDisc(T,dx,dz,{});
    const d=Math.hypot(x,y);
    const angle=d ? Math.atan2(y,x) : (personal ? Math.PI : 0);
    const r=Math.max(a*1.95,Math.min(edge,d));
    const mark={angle,size,edge:d>edge,personal,live,metres:Math.round(Math.hypot(dx,dz))};
    for (const shift of [0,1,-1,2,-2,3,-3]) {
      const dir=angle+shift*(personal ? -1 : 1)*size*2.35/r;
      mark.x=Math.cos(dir)*r;
      mark.y=Math.sin(dir)*r;
      if (reserved.every(m=>Math.hypot(m.x-mark.x,m.y-mark.y)>size+m.size)) break;
    }
    reserved.push(mark);
    return mark;
  });
}

// Prefer the text beside the marker, then the nearest clear space inside
// the rim. Reserve the player's arrow, both markers and the first label.
function caption(mark,w,h,R,used) {
  let best, cost=Infinity;
  for (let row=0;row<=Math.ceil(R/h);row++) {
    for (const y of row ? [mark.y-row*2*h,mark.y+row*2*h] : [mark.y]) {
      const space=Math.sqrt(Math.max(0,R*R-(Math.abs(y)+h)**2))-w;
      if (space<0) continue;
      for (const offset of [0,w+mark.size+2,-w-mark.size-2,space*2,-space*2]) {
        const x=Math.max(-space,Math.min(space,mark.x+offset));
        if (used.some(b=>Math.abs(x-b.x)<w+b.w && Math.abs(y-b.y)<h+b.h)) continue;
        const score=Math.hypot(x-mark.x,y-mark.y);
        if (score<cost) { best={x,y,w,h}; cost=score; }
      }
    }
    if (cost<(row+1)*2*h) break;
  }
  return best;
}

export function drawRadar(g,active,T,R,a,badge,waypoint,dpr) {
  const marks=radarMarks(active,T,R,a,badge,waypoint);
  const used=[{x:0,y:0,w:a*1.15,h:a*1.15},...marks.map(m=>({...m,w:m.size,h:m.size}))];
  const font=Math.max(9*dpr,Math.min(12*dpr,R*.12));
  g.save();
  g.translate(T.cx,T.cy);
  g.lineJoin='round';
  g.font='bold '+font+'px system-ui,sans-serif';
  g.textAlign='center';
  g.textBaseline='middle';
  for (const m of marks) {
    const color=m.live?'#ff947c':m.personal?'#ffcd56':'#63e5ff', s=m.size;
    g.save();
    g.translate(m.x,m.y);
    g.rotate(m.angle);
    g.beginPath();
    if (m.edge) {
      g.moveTo(s*1.25,0); g.lineTo(-s,s); g.lineTo(-s*.5,0); g.lineTo(-s,-s);
      g.closePath();
    } else g.arc(0,0,s*.85,0,Math.PI*2);
    g.fillStyle=color;
    g.strokeStyle='#071420';
    g.lineWidth=dpr*1.6;
    g.fill(); g.stroke();
    g.restore();
    const text=m.metres+' m';
    const w=g.measureText(text).width/2+2*dpr, h=font*.68;
    const box=caption(m,w,h,R*.9,used);
    if (!box) continue;
    used.push(box);
    g.fillStyle='#061320ee';
    g.beginPath();
    g.roundRect(box.x-w,box.y-h,w*2,h*2,h*.45);
    g.fill();
    g.fillStyle=color;
    g.fillText(text,box.x,box.y);
  }
  g.restore();
}
