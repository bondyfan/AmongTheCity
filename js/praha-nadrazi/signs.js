import { plate } from '../stationkit.js';
import { doors,levels,stairs } from './plan.js';
import { clocks,centre } from './fanta.js';

const blue='#004394', red='#c21930';
function metro(c,x,y,size){
  c.save();
  c.translate(x,y);
  c.scale(size/100,size/100);
  c.fillStyle=red;c.fillRect(-50,-50,100,100);
  c.beginPath();
  const outline=[[-32,-32],[-32,0],[-46,0],[0,41],[46,0],[32,0],[32,-32],[0,-4],[-32,-32]];
  for(const p of outline)c.lineTo(...p);
  c.strokeStyle='white';c.lineWidth=5;c.stroke();c.restore();
}
function entrance(c,w,h){
  c.fillStyle=blue;c.fillRect(0,0,w,h);
  c.fillStyle='#fff'; c.font='600 '+Math.round(h*.58)+'px Arial';
  c.textAlign='center'; c.textBaseline='middle';
  c.fillText('Praha hlavní nádraží',w*.49,h*.51,w*.72);
  metro(c,w-.57*h,h/2,.83*h);
  c.save();c.translate(h*.56,h*.5);c.scale(h/100,h/100);
  c.strokeStyle='white';c.lineWidth=4;
  c.beginPath();c.roundRect(-38,-40,76,80,10);c.stroke();
  c.beginPath();c.roundRect(-22,-29,44,45,7);c.fill();
  c.fillStyle=blue;c.fillRect(-16,-23,32,17);
  for(const d of [-1,1]){
    c.beginPath();c.arc(d*13,7,4,0,Math.PI*2);c.fill();
    c.beginPath();c.moveTo(d*12,15);c.lineTo(d*22,30);c.stroke();
  }
  c.restore();
}
function dial(c,w,h){
  c.translate(w/2,h/2);c.scale(w/2,h/2);
  c.fillStyle='#b29562';c.fillRect(-1,-1,2,2);
  for(const [r,colour] of [[.995,'#463a30'],[.93,'#e1bd73'],[.89,'#ece8d9']]){
    c.fillStyle=colour;c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.fill();
  }
  c.fillStyle='#282c2e';c.font='bold .19px Georgia';c.textAlign='center';c.textBaseline='middle';
  const hours=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  for(let i=0;i<60;i++){
    c.fillRect(-.008,-.87,.016,i%5?.038:.073);
    if(!(i%5))c.fillText(hours[i/5],0,-.66,.35);
    c.rotate(Math.PI/30);
  }
}

export function labels(k) {
  const sign=(x,y,v,w,h,text,bg=blue,yaw=0)=>k.sign(x,y,v,w,h,yaw,512,plate([text],bg),text);
  for(const x of stairs){
    sign(x,9.33,86.29,3.08,.46,'↑   Wilsonova   K+R');
    sign(x,9.33,80.95,3.08,.46,'↓   Vrchlického sady',blue,Math.PI);
  }
  for(const x of doors) {
    k.sign(x,3.09,94.14,7.28,.68,0,1024,entrance,'hlavni');
    sign(x,3.68,88.45,6.65,.55,'Praha hl. n.     •     Informace');
    k.box(x,2.7,93.86,7.1,.048,.3,'lamp');
    k.light(x,.268,94.75,7.8,4.2);
  }
  for(const [x,w,name] of [[-57.45,7.8,'W I L S O N K A'],[69.35,8.5,'BAGETERIE BOULEVARD']]){
    sign(x,2.49,93.34,w,.42,name,'#343234');
  }
  for(const x of [-19.94,54.4]){
    k.box(x,1.53,107.1,1.58,2.6,.38,'dark');
    k.box(x,.46,107.1,1.85,.46,.54,'concrete');
    k.both(x,2.59,107.1,1.53,.39,0,320,(c,w,h)=>{
      c.fillStyle=red;c.fillRect(0,0,w,h);metro(c,h*.55,h*.5,h*.89);
      c.fillStyle='white';c.font='bold '+h*.41+'px Arial';c.fillText('Hlavní nádraží',h*1.04,h*.65,w-h*1.1);
    },'metro',.202);
    k.both(x,1.52,107.1,1.48,1.68,0,256,plate(['C','↑   Letňany','↓   Háje','Metro'],'#f1ecdf','#ae2630'),'line C',.2);
  }
  sign(centre,13.3,-4.59,20.44,.85,'P R A H A   H L A V N Í   N Á D R A Ž Í','#344b48');
  for(const x of clocks)k.sign(x,25.95,-7.76,3.29,3.29,0,384,dial,'hodiny');
  for(const x of [-8,20.5,50]){
    k.box(x,8.52,-5.15,.077,2.65,.077,'steel');
    k.both(x,9.43,-5.15,1.04,.68,Math.PI/2,224,plate([x===20.5?'AE':'K+R'],'#165a9b'),x===20.5?'ae':'kr');
  }
  for(const [i,v] of levels.entries()) for(const u of [-86,1,93]){
    const tall=i<4, y=tall?11.74:10.47;
    // Each number and name faces incoming passengers in both directions.
    k.both(u,y,v,5.6,.78,Math.PI/2,640,plate(['Praha hlavní nádraží'],blue),'stanice');
    k.both(u,y,v+3.45,1.09,1.12,Math.PI/2,160,plate([String(i+1)],blue),'platform'+i);
    for(const z of [v-2.42,v+2.42,v+3.45]){
      const h=tall?1.66:.44;
      k.box(u,y+h*.5+.35,z,.05,h,.05,'steel');
    }
  }
  sign(centre,11.38,-35.82,3.38,.6,'Wilsonova   ↑',blue,Math.PI);
  sign(centre,11.48,-9.03,3.34,.66,'↑   1. nástupiště');
}
