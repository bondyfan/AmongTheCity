import { frac } from './fuel.js';
import { engineKind } from './enginekinds.js';
import { makeDrivetrain, drivetrainStep } from './drivetrain.js';

// The two common European hatches and the older island runabouts.
export const classicCabin = kind => kind === 'golf4' || kind === 'fabia' ||
  kind === 'hatch' || kind === 'miniHatch' || kind === 'short4x4';

const TAU=Math.PI*2;
const amber='#ffab82', ivory='#ffccb0', red='#ff542f';
const speed={x:174,y:110,r:78,count:12,unit:20,div:4,legend:'km/h'};
const revs={x:338,y:110,r:78,count:8,unit:1,div:5,legend:'× 1000'};
const fuel={x:54,y:140,r:37,count:2,div:4};
const health={...fuel,x:458};
const clamp=f=>Math.max(0,Math.min(1,f));
function angle(d,f) {
  return TAU*(.75+(clamp(f)-.5)*(d.legend ? .749 : .36));
}
function text(g,label,x,y,size,color=ivory,width=180) {
  g.fillStyle=color;
  g.font='bold '+size+'px Arial, sans-serif';
  g.fillText(label,x,y,width);
}
function disk(g,x,y,r,color) {
  g.beginPath(); g.arc(x,y,r,0,TAU); g.fillStyle=color; g.fill();
}
function face(g,d) {
  const {x,y,r,div,count,unit,legend}=d;
  disk(g,x,y,r+3,'#212021');
  disk(g,x,y,r+1,'#080606');
  const wash=g.createRadialGradient(x,y,0,x,y,r);
  wash.addColorStop(0,'#1b0e0b');
  wash.addColorStop(.8,'#2d100b');
  wash.addColorStop(1,'#100909');
  disk(g,x,y,r,wash);
  g.shadowColor='#ff5a20'; g.shadowBlur=3;
  for(let i=0;i<=count*div;i++) {
    const t=i/(count*div), a=angle(d,t), u=Math.cos(a), v=Math.sin(a);
    const major=i%div===0;
    const warn=d===revs ? t>=.775 : !legend && t<=.125;
    const line=major ? legend?12:9 : 5;
    g.beginPath(); g.moveTo(x+(r-4)*u,y+(r-4)*v);
    g.lineTo(x+(r-4-line)*u,y+(r-4-line)*v);
    g.strokeStyle=warn ? red : major ? ivory : amber;
    g.lineWidth=major ? 4 : 2.4; g.stroke();
    // At the crown the three-digit speed labels are just 20 texels apart.
    if(major && legend) text(g,i/div*unit,x+u*52,y+v*52,15,warn?red:ivory,17);
  }
  if(legend) text(g,legend,x,y+26,12,amber);
  else if(d===fuel) {
    // Petrol pump and hose, in the unoccupied arc below the pivot.
    g.fillStyle=amber; g.fillRect(x-7,y+11,11,15); g.fillRect(x-9,y+25,15,2);
    g.fillRect(x+6,y+14,3,10); g.fillRect(x+4,y+21,4,3);
    g.fillStyle='#160906'; g.fillRect(x-5,y+13,7,5);
  } else {
    g.save(); g.translate(x,y+18); g.rotate(.8);
    disk(g,0,-5,6,amber); disk(g,0,-8,3.8,'#140b09');
    g.fillStyle=amber; g.fillRect(-2,-3,4,13);
    g.restore();
  }
  g.shadowBlur=0;
}

function needle(g,d,value) {
  g.save();
  g.translate(d.x,d.y); g.rotate(angle(d,value));
  g.shadowColor='#ff3b00'; g.shadowBlur=5;
  g.beginPath(); g.moveTo(-10,-3.3); g.lineTo(d.r-7,-1.4);
  g.lineTo(d.r-7,1.4); g.lineTo(-10,3.3); g.closePath();
  g.fillStyle='#ff713b'; g.fill();
  g.fillStyle=ivory; g.fillRect(4,-.9,d.r-13,1.8);
  g.shadowBlur=0;
  disk(g,0,0,d.legend?8:5,'#4f2c23');
  disk(g,0,0,d.legend?6:4,'#1e1713');
  g.restore();
}

// Stationary scale artwork is shared. Only hands and LCDs need painting
// on the occupied car's atlas each tick.
let artwork;
function scales() {
  if(artwork) return artwork;
  artwork=document.createElement('canvas');
  artwork.width=512; artwork.height=224;
  const g=artwork.getContext('2d');
  g.textAlign='center'; g.textBaseline='middle';
  g.fillStyle='#080709'; g.fillRect(0,0,512,224);
  for(const d of [speed,revs,fuel,health]) face(g,d);
  return artwork;
}

// The car audio system normally owns the gearbox. Without an audio context,
// use the same ratios and shifts locally so the tachometer still responds.
export function gaugeDrive(car) {
  let fallback;
  const off={rpm:0}, cranking={rpm:225};
  return (drive,dt)=>{
    if (car.ignition==='off' || car.ignition==='cranking') {
      fallback=null;
      return car.ignition==='off' ? off : cranking;
    }
    return drive ?? drivetrainStep(fallback ??= makeDrivetrain(engineKind(car.kind).box),
      Math.abs(car.speed||0),car.driveLoad,dt,car.slip01);
  };
}

export function classicReadings(car,drive) {
  const kph=Math.abs(car.vGround ?? car.speed ?? 0)*3.6;
  const rpm=car.ignition==='off' ? 0 : car.ignition==='cranking' ? 225 :
    drive?.rpm ?? engineKind(car.kind)?.eng.idle ?? 800;
  return { kph, rpm, tank:frac(car), condition:clamp(1-(car.damage??0)) };
}

export const radioLCD={x:520,y:58,w:368,h:108};

export function classicGauges(g,car,drive,time,radio) {
  const {kph,rpm,tank,condition}=classicReadings(car,drive);
  const off=car.ignition==='off', starting=car.ignition==='cranking';
  g.fillStyle='#080709'; g.fillRect(0,0,1024,224);
  g.drawImage(scales(),0,0);
  needle(g,speed,kph/240);
  needle(g,revs,rpm/8000);
  needle(g,fuel,off ? 0 : tank);
  needle(g,health,off ? 0 : condition);
  if(off) {
    // The receiver can already be on when the driver gets in.
    g.fillStyle='rgba(0,0,0,.76)'; g.fillRect(0,0,512,224);
    if(!radio) return;
  } else {
    text(g,Math.round(kph),speed.x,163,19,amber);
    text(g,time,revs.x,163,16,amber);
    if(starting || tank<.13) disk(g,fuel.x,192,6,'#ff912a');
    if(starting || condition<.35) disk(g,health.x,192,6,red);
  }
  // Keep the bottom row away from the driver's sleeve on either side.
  const {x,y,w,h}=radioLCD;
  g.fillStyle='#3f170c'; g.fillRect(x,y,w,h);
  text(g,radio?.station?.name || 'FM OFF',x+w/2,y+39,61,amber,w-72);
  text(g,time,x+(radio ? 264 : w/2),y+87,32,ivory,86);
  if(radio) {
    text(g,radio.volume+'%',x+102,y+87,32,ivory,73);
    for(let i=0;i<10;i++) {
      g.fillStyle=i*10<radio.volume ? amber : '#692e18';
      g.fillRect(x+146+i*7,y+94-i*1.6,5,5+i*1.6);
    }
  }
}
