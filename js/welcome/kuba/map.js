// Same mint K as the station meeting. It is an overlay, never a peer,
// clickable destination or part of the one-second career mark cache.
const MINT = '#78f3cf';
const INK = '#101d29';

export function kubaPin(g,x,y,r) {
  g.save();
  g.beginPath();
  g.arc(x,y,r,0,Math.PI*2);
  g.fillStyle = MINT;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = r*.22;
  g.stroke();
  g.fillStyle = INK;
  g.font = '800 '+r*1.35+'px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('K',x,y);
  g.restore();
}

export function drawWorldKuba(map,g,p,W,H,k) {
  const d = map._dpr;
  const spot = map._peerScreen(p,W,H,k,14*d);
  if (!spot) return;
  const {sx,sy} = spot;
  const metres = Math.hypot(p.x-map._px,p.z-map._pz);
  const label = !Number.isFinite(metres) ? 'Kuba' : 'Kuba · ' +
    (metres<1000 ? Math.round(metres)+' m' : (metres/1000).toFixed(1).replace('.',',')+' km');
  g.save();
  g.font = map._pfont;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const w = Math.min(W-4*d,g.measureText(label).width+35*d), h = 24*d;
  const x = Math.max(2*d,Math.min(W-w-2*d,sx-w/2));
  // Keep clear of the player and flag even when the three pins coincide.
  const wp = map.waypoint;
  const playerX = W/2+(map._px-map.cx)*k;
  const playerY = H/2+(map._pz-map.cz)*k;
  const flagX = wp ? W/2+(wp.x-map.cx)*k : NaN;
  const flagY = wp ? H/2+(wp.z-map.cz)*k : NaN;
  let y;
  for (let i=0;i<6;i++) {
    const gap = (32+30*(i>>1))*d;
    const top = i%2 ? sy+gap : sy-h-gap;
    if (top<2*d || top+h>H-2*d) continue;
    y = top;
    if (playerX>x-12*d && playerX<x+w+12*d && playerY>y-12*d && playerY<y+h+12*d) continue;
    if (flagX>x-10*d && flagX<x+w+10*d && flagY>y && flagY<y+h+24*d) continue;
    break;
  }
  y ??= Math.max(0,(H-h)/2);
  g.beginPath();
  g.moveTo(sx,sy);
  g.lineTo(Math.max(x+8*d,Math.min(x+w-8*d,sx)),y<sy ? y+h : y);
  g.strokeStyle = MINT;
  g.lineWidth = 1.5*d;
  g.stroke();
  g.beginPath();
  g.arc(sx,sy,5*d,0,Math.PI*2);
  g.fillStyle = MINT;
  g.fill();
  g.strokeStyle = INK;
  g.stroke();
  g.beginPath();
  g.roundRect(x,y,w,h,7*d);
  g.fillStyle = INK;
  g.fill();
  g.strokeStyle = MINT;
  g.stroke();
  kubaPin(g,x+13*d,y+h/2,8*d);
  g.fillStyle = '#f6fffa';
  g.fillText(label,x+25*d,y+h/2,w-30*d);
  g.restore();
}
