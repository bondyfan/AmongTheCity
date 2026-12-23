import * as THREE from 'three';
import { parts } from './police-gear-parts.js';
import { SLOT } from './characters/skeletonmap.js';
import { shield } from './police-emblem.js';

const kits = new WeakMap();
const nylon=0x20262d, loop=0x343b43, trim=0x454e56, black=0x11151c;
const lens=0x4b6579, led=0xca2821, button=0x929ca6, tape=0xffffff, number=0xfffeff;
const swatches=[nylon,loop,trim,black,lens,led,button];
const tabs={pm06:'047158',pm07:'062514',pm03:'058320',pf01:'073492'};

// Top quarter for all name tapes. The lower rows hold a sleeve patch,
// chest tab and the solid fabric and hardware colours.
export function patrolInsignia(czech) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const g=canvas.getContext('2d');
  g.fillStyle='#141b24';g.fillRect(0,0,512,512);
  g.strokeStyle='#46525b';g.lineWidth=3;
  g.setLineDash([6,4]);g.strokeRect(7,7,498,114);g.setLineDash([]);
  g.textAlign='center';
  g.font='bold 114px Arial, sans-serif';
  g.fillStyle=czech?'#fff1c1':'#edf2ed';
  g.fillText(czech?'POLICIE':'POLICE',256,104,466);
  if(czech) {
    g.fillStyle='#112848';g.fillRect(8,142,198,254);
    g.strokeStyle='#e6e9e2';g.lineWidth=5;g.strokeRect(15,149,184,239);
    shield(g,107,242,142);
    g.fillStyle='#fff';g.font='bold 39px Arial';g.fillText('POLICIE',107,368,162);
    Object.values(tabs).forEach((id,i)=>{
      const y=171+i*69;
      g.fillStyle='#fcda80';g.font='bold 44px monospace';g.fillText(id,401,y+15,148);
      g.fillStyle='#f9f8ed';g.fillRect(257,y-18,53,18);
      g.fillStyle='#c92233';g.fillRect(257,y,53,18);
      g.fillStyle='#13529b';g.beginPath();g.moveTo(257,y-18);g.lineTo(284,y);g.lineTo(257,y+18);g.fill();
    });
    swatches.forEach((c,i)=>{
      g.fillStyle='#'+c.toString(16).padStart(6,'0');
      g.fillRect(i*72,432,72,80);
    });
  }
  const map=new THREE.CanvasTexture(canvas);
  map.flipY=false;
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// Fitted to the chest depth of each GLB in its rest pose. Keep the
// microphone, camera and the pouch flaps on the same joint as the carrier.
export function patrolVest(av) {
  if(kits.has(av))return kits.get(av);
  const female=av.sex==='f';
  const y=av.rig.dims.shoulderY;
  const front={pm03:-.16,pm06:-.158,pm07:-.15,pf01:-.116}[av.id];
  const back=female ? .166 : .157, w=female ? .281 : .318;
  const a=parts();
  a.attach(av.rig.slotBone[SLOT.chest]);
  const box=(c,width,height,depth,x,dy,z,rx=0,rz=0)=>a.box(c,width,height,depth,x,y+dy,z,rx,0,rz);

  for(const s of [-1,1]) {
    const z=s===1?back:front;
    a.plate(nylon,w,.314,.048,0,y-.191,z-s*.012,w*.81,.05,-s*.008);
    for(const sign of [-1,1]){
      const x=sign*w*.327;
      box(nylon,.059,.14,.026,x,-.024,z-s*.031,-s*.61,-sign*.11);
      box(loop,.06,.025,.032,x,-.019,z-s*.033,-s*.61,-sign*.11);
      box(black,.054,.013,.035,x,-.035,z-s*.022,-s*.61);
    }
    for(let i=0;i<5;i++){
      const dy=-.175-i*.037;
      box(loop,w*.91,.022,.009,0,dy,z+s*.012);
      for(let j=-3;j<=3;j++) box(nylon,.004,.023,.011,j*w*.124,dy,z+s*.013);
    }
  }
  // Wrap the webbing around the ribs under the arms.
  for(const s of [-1,1]) {
    box(nylon,.04,.144,back-front-.03,s*(w/2-.022),-.256,(front+back)/2);
    for(let i=0;i<3;i++) box(loop,.045,.02,back-front-.064,s*(w/2-.022),-.215-.041*i,(front+back)/2);
  }
  box(black,.27,.078,.018,0,-.106,back+.013);
  box(tape,.262,.069,.004,0,-.106,back+.024);
  box(black,.197,.064,.023,0,-.104,front-.016);
  box(tape,.19,.053,.004,0,-.104,front-.03);

  // Twin covered pouches and a small ID panel.
  for(const sign of [-1,1]){
    const x=sign*.05;
    box(black,.096,.11,.057,x,-.27,front-.035);
    box(nylon,.091,.109,.032,x,-.269,front-.053);
    box(loop,.093,.041,.013,x,-.239,front-.071,.08);
    box(black,.02,.026,.008,x,-.255,front-.081);
    box(trim,.013,.009,.009,x,-.254,front-.082);
  }
  box(number,.097,.027,.005,-.05,-.173,front-.024);

  // Chest camera with a recessed lens and recording light.
  box(black,.048,.067,.027,.063,-.174,front-.033);
  box(trim,.04,.034,.007,.063,-.163,front-.049);
  a.oval(black,.014,.014,.005,.063,y-.163,front-.053);
  a.oval(lens,.01,.01,.004,.063,y-.163,front-.056);
  box(led,.006,.003,.003,.074,-.193,front-.048);

  // Shoulder radio, grille, side key and antenna with a thickened foot.
  const x=-w*.386;
  box(black,.047,.072,.041,x,-.079,front-.021,0,-.13);
  for(let i=0;i<6;i++)box(trim,.032,.0025,.005,x,-.062-i*.006,front-.043);
  box(button,.02,.005,.005,x,-.102,front-.044);
  box(black,.012,.026,.013,x-.009,-.038,front-.021);
  box(black,.005,.076,.006,x-.009,.005,front-.021,0,.07);
  const geo=a.geometry(), {position:p,color}=geo.attributes;
  const uv=[],c=new THREE.Color();
  const tabY=171+69*Object.keys(tabs).indexOf(av.id);
  for(let i=0;i<p.count;i++){
    const hex=c.fromBufferAttribute(color,i).getHex();
    const x=p.getX(i), dy=p.getY(i)-y, z=p.getZ(i);
    if(hex===tape) {
      const rear=z>0;
      uv.push(.5+x/(rear ? .262 : -.19),(.5-(dy+.104+(rear ? .002 : 0))/(rear ? .069 : .053))*.25);
    } else if(hex===number) {
      uv.push((368-(x+.05)*2500)/512,(tabY-(dy+.173)*2180)/512);
    } else uv.push((36+72*swatches.indexOf(hex))/512,.92);
  }
  geo.deleteAttribute('color');
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('feature',new THREE.BufferAttribute(new Uint8Array(p.count).fill(4),1));
  kits.set(av,geo);
  return geo;
}
