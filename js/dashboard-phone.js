// Dedicated portrait region of the active car's existing instrument atlas.
const screen={x:904,y:2,w:110,h:220};
export const phoneDisplay={w:.073,h:.157,atlas:screen};

function turnBanner(g,turn) {
  g.fillStyle='#007361';
  g.fillRect(0,16,screen.w,36);
  // Mirrored vector arrow, readable even without a turn glyph in the font.
  g.save();
  g.translate(19,33);
  if(turn.dir==='left') g.scale(-1,1);
  g.beginPath();
  g.moveTo(-8,12); g.lineTo(-8,-2); g.quadraticCurveTo(-8,-6,-4,-6);
  g.lineTo(9,-6); g.moveTo(3,-12); g.lineTo(9,-6); g.lineTo(3,0);
  g.lineJoin='round'; g.strokeStyle='white'; g.lineWidth=4; g.stroke();
  g.restore();
  g.fillStyle='white'; g.font='bold 22px system-ui';
  g.fillText(Math.round(turn.dist)+' m',70,33,69);
}

export function drawPhone(g,chart,radar,street,time,apps) {
  const {x,y,w,h}=screen;
  g.save();
  g.translate(x,y);
  g.beginPath(); g.roundRect(0,0,w,h,16); g.clip();
  g.fillStyle='#111b28'; g.fillRect(0,0,w,h);
  if (apps) {
    g.drawImage(apps,0,0,w,h);
    g.restore();
    return;
  }
  if(chart) g.drawImage(chart,0,0,w,h);
  else {
    g.fillStyle='white'; g.font='bold 18px system-ui';
    g.fillText('GPS',w/2,h/2);
  }
  g.fillStyle='#263544'; g.fillRect(0,0,w,16);
  g.fillStyle='#030506'; g.beginPath(); g.roundRect(37,3,36,10,5); g.fill();
  g.fillStyle='#172033'; g.beginPath(); g.arc(67,8,2,0,Math.PI*2); g.fill();
  g.fillStyle='white'; g.font='bold 10px system-ui';
  g.fillText(time,22,9);
  for(let i=0;i<4;i++) g.fillRect(78+i*2.6,11-i*1.6,1.9,2+i*1.6);
  g.beginPath(); g.roundRect(90,6,11,6,1.6); g.fill();
  g.fillRect(101,8,1,2);
  const turn=radar?.waypoint && radar.nav?.nextTurn;
  if(turn && (turn.dir==='left' || turn.dir==='right') && turn.dist<1000)
    turnBanner(g,turn);
  g.fillStyle='#101922'; g.fillRect(0,h-26,w,26);
  g.fillStyle='white'; g.font='bold 13px system-ui';
  g.fillText(street || 'Mapy',w/2,h-16,w-8);
  g.fillRect(38,h-5,34,2);
  g.restore();
}
