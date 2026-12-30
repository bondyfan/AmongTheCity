import { SITE, GATE, FINISH, LIMIT, WIDTH, makeCourse, junction } from './course.js';
import { region } from '../regions.js';

// The site is absent from the source road tiles. Keep the two map cameras,
// the dashboard and the timing display on the same centreline.
let outline;
export function drawCircuit(g,{cx,cy,k,ox,oz,c=1,s=0},foreign=false) {
  if(k<.045 || (!foreign && !region().czech))return;
  const dx=SITE.x-ox,dz=SITE.z-oz;
  if(Math.abs(dx)>LIMIT.x+(cx+cy)/k || Math.abs(dz)>-junction(GATE)+(cx+cy)/k)return;
  if(!outline) {
    outline=new Path2D();
    for(const p of makeCourse().nodes)outline.lineTo(p.x,p.z);
    outline.closePath();
  }
  g.save();
  g.setTransform(k*c,k*s,-k*s,k*c,cx+(c*dx-s*dz)*k,cy+(s*dx+c*dz)*k);
  g.lineJoin='round';
  g.fillStyle='rgba(12,46,41,.63)';
  g.fillRect(-LIMIT.x,-LIMIT.z,2*LIMIT.x,2*LIMIT.z);
  g.strokeStyle='#102538';g.lineWidth=WIDTH*2+3/k;g.stroke(outline);
  g.strokeStyle='#79ead4';g.lineWidth=WIDTH*2;g.stroke(outline);
  g.fillStyle='#bccee0';g.fillRect(GATE-6,junction(GATE),12,-LIMIT.z-junction(GATE));
  g.fillStyle='#ff594f';g.fillRect(GATE-6,-LIMIT.z,12,70);
  g.fillStyle='#fff';g.fillRect(FINISH.x-4,FINISH.z-17,8,34);
  g.restore();
}
