// Draw in a 256 px square. The two serif Ls use the same die; the red i
// is a separate diagonal stroke and dot. No font or external image needed.
export function lidlMark(g) {
  const blue = '#0050aa', red = '#e60a14', yellow = '#fff000';
  const circle = (x,y,r,ink) => {
    g.fillStyle=ink;
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  };
  const letter = x => {
    g.beginPath();
    g.moveTo(x,102); g.lineTo(x+31,102); g.lineTo(x+31,108);
    g.lineTo(x+27,108); g.lineTo(x+27,144);
    g.lineTo(x+38,144); g.lineTo(x+46,129);
    g.lineTo(x+51,129); g.lineTo(x+51,153);
    g.lineTo(x,153); g.lineTo(x,147); g.lineTo(x+4,147);
    g.lineTo(x+4,108); g.lineTo(x,108); g.closePath(); g.fill();
  };
  g.fillStyle=blue; g.fillRect(0,0,256,256);
  circle(128,128,119,yellow);
  circle(128,128,112,red);
  circle(128,128,105,yellow);
  g.fillStyle=blue;
  letter(27); letter(177);
  g.beginPath();
  g.moveTo(119,102); g.lineTo(147,102);
  g.bezierCurveTo(184,102,184,153,147,153);
  g.lineTo(119,153); g.lineTo(119,147); g.lineTo(123,147);
  g.lineTo(123,108); g.lineTo(119,108); g.closePath(); g.fill();
  g.fillStyle=yellow;
  g.beginPath(); g.moveTo(145,111); g.bezierCurveTo(158,111,158,144,145,144);
  g.closePath(); g.fill();
  circle(89,96,12.5,red);
  g.fillStyle=red;
  g.beginPath(); g.moveTo(76,132); g.lineTo(104,109); g.lineTo(131,141);
  g.lineTo(136,137); g.lineTo(141,143); g.lineTo(116,164);
  g.lineTo(111,158); g.lineTo(115,154); g.lineTo(91,126);
  g.lineTo(81,138); g.closePath(); g.fill();
}
