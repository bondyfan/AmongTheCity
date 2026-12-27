import { PANELS } from '../signfaces.js';

// Two unused patches below the sign backs. Only the LCD emits light.
export function paintLocker(g, glow) {
  function parcel(x,y) {
    g.save();
    g.translate(x,y);
    g.strokeStyle='#fff'; g.lineWidth=3.2; g.lineJoin='round';
    g.beginPath();
    g.moveTo(-17,-9); g.lineTo(0,-17); g.lineTo(17,-9);
    g.lineTo(17,9); g.lineTo(0,17); g.lineTo(-17,9); g.closePath();
    g.moveTo(-17,-9); g.lineTo(0,-1); g.lineTo(17,-9);
    g.moveTo(0,-1); g.lineTo(0,17); g.moveTo(-8,-13); g.lineTo(9,-5); g.lineTo(9,1);
    g.stroke();
    g.restore();
  }
  const [a,b]=PANELS.lockerLabel;
  g.save();
  g.translate(a,b);
  parcel(24,25);
  g.fillStyle='#fff'; g.font='bold 31px Arial, sans-serif';
  g.fillText('VÝDEJ ZÁSILEK',57,36,246);
  g.restore();

  const [x,y,w,h]=PANELS.lockerScreen;
  g.save();
  g.translate(x,y);
  g.fillStyle='#093254'; g.fillRect(-6,-6,w+12,h+12);
  g.fillStyle='#137abe'; g.fillRect(0,0,w,66);
  parcel(w/2,33);
  g.fillStyle='#71f4db'; g.fillRect(12,75,w-24,24);
  g.fillStyle='#093254'; g.textAlign='center'; g.font='bold 14px Arial, sans-serif';
  g.fillText('VYZVEDNOUT',w/2,92);
  g.restore();
  glow.drawImage(g.canvas,x,y,w,h,x,y,w,h);
}
