// Classic layout of the Octavia IV Virtual Cockpit, rendered in the same
// two-part canvas as Columbus. References for the scales and dial pointers:
// https://www.skoda-storyboard.com/en/octavia_044-2/
// https://www.skoda-storyboard.com/en/octavia_079/
import { frac, tankOf } from './fuel.js';
import { gaugeDrive } from './classic-gauges.js';

export const octaviaCabin = kind => kind==='octavia' || kind==='octaviaCombi' ||
  kind==='sedan' || kind==='kombi';

const white='#fbfdff', silver='#c3ceda', aqua='#60e5cc', black='#06080c';
const tau=2*Math.PI;
const dialY=85, revX=134, speedX=378;
const speedMarks=[0,20,40,60,80,100,120,140,160,180,200,220,240,260];
const revMarks=[0,10,20,30,40,50,60,70,80];
const speedIndex=kph=>kph<=100 ? kph/20 : 5+(kph-100)/32;
const speedAngle=kph=>tau*(.375+.075*Math.min(10,speedIndex(kph)));
const revAngle=rpm=>tau*(.375+.75*Math.min(1,rpm/8000));

function text(g,label,x,y,size,color=white,width=220,weight=500) {
  g.fillStyle=color;
  g.font=weight+' '+size+'px system-ui, sans-serif';
  g.fillText(String(label),x,y,width);
}
function stroke(g,x,y,x2,y2,c,width=2){
  g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);
  g.lineWidth=width;g.strokeStyle=c;g.stroke();
}
function arc(g,x,y,r,width,c,a=0,b=tau){
  g.beginPath();g.arc(x,y,r,a,b);
  g.lineWidth=width;g.strokeStyle=c;g.stroke();
}
function disk(g,x,y,r,c){
  g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=c;g.fill();
}
function gradient(g,y,h,a,b) {
  const fill=g.createLinearGradient(0,y,0,y+h);
  fill.addColorStop(0,a);fill.addColorStop(1,b);
  return fill;
}
function dial(g,x,revs) {
  const y=dialY;
  const edge=gradient(g,14,140,'#bcc9e5','#5d7287');
  disk(g,x,y,70,gradient(g,10,140,'#070917','#102436'));
  arc(g,x,y,70,1.4,white);
  arc(g,x,y,66.6,4.2,edge);
  arc(g,x,y,48,1,'#93a9bd');
  if(revs)arc(g,x,y,66.6,4.2,'#ff553f',revAngle(6250),revAngle(8000));
  const marks=revs ? revMarks : speedMarks;
  const angle=v=>revs ? revAngle(v*100) : speedAngle(v);
  for(const [i,v] of marks.entries()) {
    const a=angle(v);
    g.save();
    g.translate(x,y);
    g.rotate(a+Math.PI/2);
    stroke(g,0,-69,0,-62,'#030913',2);
    if(revs || (i%2===1 && i<6) || (i>=7 && i%2===1)){
      text(g,v,0,-56,12,revs&&v>60 ? '#ff857d' : white,22);
    }
    g.restore();
    if(i===marks.length-1)continue;
    const div=revs ? 4 : 2;
    for(let j=1;j<div;j++) {
      const t=a+(angle(marks[i+1])-a)*j/div, u=Math.cos(t), w=Math.sin(t);
      stroke(g,x+65*u,y+65*w,x+69*u,y+69*w,'#101722',1.2);
    }
  }
}

let face;
function backdrop() {
  if(face)return face;
  face=document.createElement('canvas');
  face.width=512;face.height=224;
  const g=face.getContext('2d');
  g.textAlign='center';g.textBaseline='middle';
  g.scale(1,224/172);
  g.fillStyle=black;g.fillRect(0,0,512,172);
  g.fillStyle=gradient(g,0,140,'#060810','#194568');g.fillRect(53,0,406,142);
  const reflection=gradient(g,23,120,'#85ceff00','#85ceff50');
  for(let n=-75;n<=75;n++)stroke(g,256+n,23,256+n*2.7,142,reflection,.85);
  dial(g,revX,true);dial(g,speedX,false);
  text(g,'km/h',256,111,14,silver);
  text(g,'130',41,32,8);text(g,'90',41,77,8);text(g,'50',41,132,8);
  text(g,'°C',41,96,10);text(g,'1/1',471,32,8);
  text(g,'1/2',471,78,8);text(g,'R',471,132,8);
  stroke(g,223,142,209,171,silver,1.5);
  stroke(g,289,142,303,171,silver,1.5);
  return face;
}

function needle(g,x,angle) {
  g.save();g.translate(x,dialY);g.rotate(angle);
  stroke(g,35,0,72,0,'#080d15',6);
  stroke(g,37,0,72,0,white,3);
  g.restore();
}

function bars(g,side,level,col) {
  for(let i=0;i<8;i++) {
    const y=131-i*14;
    const on=i<Math.ceil(level*8);
    stroke(g,256+side*224,y,256+side*(247-1.6*Math.abs(i-3.5)),y,on?col:'#323947',on?3.7:2);
  }
}

function virtualCockpit(g,car,drive,speed,gear,time,warm,radio) {
  g.drawImage(backdrop(),0,0);
  g.save();g.scale(1,224/172);
  const tank=frac(car), revs=car.ignition==='cranking' ? 225 : drive.rpm ?? 800;
  needle(g,revX,revAngle(revs));
  needle(g,speedX,speedAngle(speed));
  bars(g,-1,.5*warm,white);
  bars(g,1,tank,tank<.12 ? '#ffaf3a' : white);
  text(g,gear,256,32,20,white,68,600);
  text(g,speed,256,76,63,white,96,550);
  text(g,time,256,154,14,silver);
  // Estimate the cruise range from the litres left and the two consumption
  // figures in fuel.js. Acceleration and high speed shorten the actual range.
  const rate=car.kind==='octaviaCombi' ? 7.9 : 7.6;
  const km=Math.round(100*tankOf(car.kind)*tank/rate);
  const fuel=tank<.12 ? '#ffaf3a' : white;
  g.fillStyle=fuel;
  g.fillRect(revX-6,57,10,12);g.fillRect(revX-8,68,14,2);
  stroke(g,revX+3,62,revX+7,65,fuel);
  stroke(g,revX+7,65,revX+7,69,fuel);
  g.fillStyle=black;g.fillRect(revX-4,59,6,4);
  text(g,km+' km',revX,87,18,fuel,73);
  text(g,'Dojezd',revX,106,12,silver);
  if(radio?.station){
    disk(g,speedX,68,14,gradient(g,53,30,'#476d9e','#242342'));
    text(g,'♫',speedX,67,18);
    text(g,radio.station.name,speedX,100,15,white,77);
  } else {
    text(g,Math.round(revs/10)*10,speedX,81,20);
    text(g,'ot/min',speedX,103,12,silver);
  }
  g.restore();
}

function columbus(g,chart,radar,street,time,radio) {
  g.save();g.translate(512,0);
  const next=radar?.waypoint && radar.nav?.nextTurn;
  const turn=next && (next.dir==='left'||next.dir==='right') && next.dist<1000;
  // The actual HUD map, route, target pin and heading arrow. Keep its map
  // origin inside the tile, clear of the street and next-turn banner.
  if(chart)g.drawImage(chart,52,15,286,180);
  else text(g,'Navigace',196,112,25);
  g.fillStyle='#061322d9';g.fillRect(52,15,286,39);
  text(g,turn ? (next.dir==='left'?'↰  ':'↱  ')+Math.round(next.dist)+' m' : street||'Navigace',
    195,35,19,white,264);
  if(turn && street)text(g,street,195,68,15,white,264);
  g.fillStyle=gradient(g,15,180,'#202936','#0f131c');
  g.fillRect(342,15,159,180);
  disk(g,421,60,29,gradient(g,30,60,'#4e8d95','#13404d'));
  text(g,'♫',421,59,33);
  text(g,radio?.station?.name||'Rádio',421,115,19,white,146,600);
  const live=radio?.status==='live';
  text(g,live ? radio.volume+' %' : radio ? '…' : 'Vypnuto',421,140,15,silver);
  text(g,live ? '◀   ▮▮   ▶' : '◀   ▷   ▶',421,173,16);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)disk(g,18+i*8,120+j*8,2,white);
  stroke(g,16,63,26,54,white);stroke(g,26,54,36,63,white);
  stroke(g,18,62,18,71,white);stroke(g,34,62,34,71,white);
  stroke(g,18,71,34,71,white);
  text(g,'HOME',26,84,10);
  text(g,'MENU',26,151,10);
  g.fillStyle='#0a0c11';g.fillRect(50,195,452,29);
  stroke(g,73,207,85,207,'#47bbf4',3);
  text(g,'AUTO',121,207,15,white);
  text(g,'+',163,207,20,'#fc5b58');
  text(g,time,277,207,18,white);
  stroke(g,384,207,396,207,'#47bbf4',3);
  text(g,'AUTO',432,207,15,white);
  text(g,'+',475,207,20,'#fc5b58');
  stroke(g,52,194,336,194,aqua,2.4);
  g.restore();
}

export function octaviaDisplay(g,car) {
  const shift=gaugeDrive(car);
  let warm=0;
  return {
    step(drive,dt) {
      // No physical coolant system. Animate the left temperature ladder
      // towards operating temperature while the engine is running.
      const on=car.ignition!=='off';
      warm+=((on?1:0)-warm)*(1-Math.exp(-dt/(on?32:180)));
      return shift(drive,dt);
    },
    draw(drive,speed,gear,time,chart,radar,street,radio) {
      g.fillStyle=black;g.fillRect(0,0,1024,224);
      if(car.ignition==='off') {
        text(g,time,768,117,43,silver);
        if(speed)text(g,speed,256,106,62);
        return;
      }
      virtualCockpit(g,car,drive,speed,gear,time,warm,radio);
      columbus(g,chart,radar,street,time,radio);
    }
  };
}
