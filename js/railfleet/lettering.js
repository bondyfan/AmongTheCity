import * as THREE from 'three';
import { Batch, sides } from './geometry.js';
import { deferSheet } from '../loading/mobile-sheet.js';

// Single sheet for the entire fleet. The logo is drawn as two interlocking
// tracks. No external fonts, web requests or one-texture-per-window labels.
const prints = [
  'symbol','carrier','comfort','rail','regio','pendolino','1','2',
  '362 159-6','193 205-2','384 001-5','1216 233','681 003-0','682 003-9',
  '80-90 019-1','80-91 004-2','BISTRO','RESTAURANT','INFO','D-ELOC   91 80 6 193 205-2',
  'CZ-ČD   73 54   20-91    230   RIC   51 t','CZ-RJ   61 81   19-90    200   RIC',
  '1. TŘÍDA','2. TŘÍDA','RELAX','STANDARD','JÍDELNÍ VŮZ','RODINNÝ ODDÍL',
  'KOLA  /  BIKES','menu','i     Wi-Fi     230 V','EUROPEAN LOCOMOTIVE LEASING',
];
function logo(ctx,x,y,w) {
  ctx.save();
  ctx.translate(x,y); ctx.scale(w/100,w/100);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 7.4;
  ctx.beginPath();
  ctx.moveTo(15,4); ctx.lineTo(47,4);
  ctx.moveTo(42,42); ctx.lineTo(51,4); ctx.lineTo(79,4);
  ctx.bezierCurveTo(101,4,98,26,92,43);
  ctx.quadraticCurveTo(86,61,72,61); ctx.lineTo(19,61);
  ctx.bezierCurveTo(-7,61,5,16,24,16);
  ctx.lineTo(45,16);
  ctx.moveTo(43,26); ctx.lineTo(26,26);
  ctx.bezierCurveTo(14,26,10,50,21,50); ctx.lineTo(71,50);
  ctx.bezierCurveTo(81,50,88,14,78,14);
  ctx.lineTo(59,14); ctx.lineTo(52,42);
  ctx.stroke();
  ctx.restore();
}

let material;
export function printMaterial() {
  if (material || typeof document==='undefined') return material;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const map = new THREE.CanvasTexture(canvas);
  if (!deferSheet(map, paintPrints)) paintPrints(canvas.getContext('2d'));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  material = new THREE.MeshLambertMaterial({map, vertexColors:true, alphaTest:0.31, side:THREE.DoubleSide});
  return material;
}

function paintPrints(c) {
  prints.forEach((name,i) => {
    c.save();
    c.translate(i%4*512,Math.floor(i/4)*256);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 155px Arial, sans-serif';
    if (name==='menu') {
      c.fillStyle='#efe8d5'; c.fillRect(0,0,512,256);
      c.fillStyle='#1f405b'; c.fillRect(0,43,512,41);
      c.textAlign='left'; c.font='bold 24px Arial'; c.fillStyle='#ffffff';
      c.fillText('Palubní nabídka',32,65);
      c.font='bold 23px Arial'; c.fillStyle='#373e44';
      c.fillText('Snídaně',37,109);
      c.fillText('Polévka dne',37,143);
      c.fillText('Káva a dezerty',37,177);
      for(let j=0;j<3;j++){
        c.fillStyle='#c68c45'; c.beginPath(); c.arc(328+55*j,141,25,0,Math.PI*2); c.fill();
        c.fillStyle=['#7b542c','#d2a655','#5a4331'][j]; c.beginPath(); c.arc(328+55*j,141,17,0,Math.PI*2); c.fill();
      }
    } else if (name==='symbol') { c.scale(1.38,1); logo(c,14,15,344); }
    else if (name==='carrier' || name==='rail') {
      c.scale(1,2.4);
      logo(c,9,10,130);
      c.font = name==='rail' ? 'italic 900 95px Arial' : 'bold 70px Arial';
      c.fillText(name==='rail'?'railjet':'České dráhy',324,57,351);
    } else if (name==='comfort') {
      c.scale(1,2.35);
      c.font = 'bold 85px Arial'; c.fillStyle = '#1194d0'; c.fillText('Comfort',174,57,326);
      c.fillStyle = '#192e57'; c.fillText('Jet',409,57,142);
    } else if (name==='regio') {
      // Match the twin slashes to the cap height of the wordmark.
      c.transform(1,0,-.05,1,6,0);
      c.fillStyle='#dd2021';
      c.fillRect(13,57,15,144); c.fillRect(40,57,15,144);
      c.font='bold 199px Arial, sans-serif';
      c.fillText('REGIO',205,142,264);
      c.fillStyle='#202960'; c.fillText('JET',417,142,160);
    } else {
      if (name==='pendolino') c.font = 'italic bold 170px Arial';
      c.fillText(name,256,141,490);
    }
    c.restore();
  });
  // The unprinted panels of a distant locomotive sample a white swatch
  // above the RegioJet decal, outside its UV rectangle.
  c.fillStyle='#fff';
  c.fillRect(240,260,32,32);
}

const whiteUV=[256/2048,1-276/2048];
export class Labels extends Batch {
  face(color,a,b,c,d,rect) {
    if(rect) return super.face(color,a,b,c,d,rect);
    super.face(color,a,b,c,d);
    for(let i=0;i<(d?4:3);i++) this.uv.push(...whiteUV);
  }
  add(name,x,y,z,w,h,color,side,axis='z',slope=0) {
    const i = prints.indexOf(name);
    if (i<0) throw new Error('Unknown train marking '+name);
    const cx = (i%4+0.5)/4, cy = 1-(Math.floor(i/4)+0.5)/8;
    const dx = (name==='1'||name==='2') ? 0.029 : 0.124;
    const dy = i>=4 ? 0.041 : 0.061;
    const pt = (a,b) => axis==='z' ? [x+a*w*side,y+b*h,z] : [x+slope*b*h,y+b*h,z-a*w*side];
    this.face(color,pt(-0.5,-0.5),pt(0.5,-0.5),pt(0.5,0.5),pt(-0.5,0.5),
      [cx-dx,cy-dy,cx+dx,cy+dy]);
  }
}

// Destination boards use a separate shared geometry and a reference counted
// material so that turning around does not rebuild the carriage or its UVs.
const boards = new Map(), locations = new WeakMap();
export function destinationBoard(s,near) {
  if (!s.passenger || typeof document==='undefined') return {};
  if (!locations.has(s)) {
    const batch = new Batch();
    const u = s.doors.at(-1), x = u + (u>0 ? 1 : -1)*1.24;
    for (const d of sides) {
      const z = d*(s.width/2+0.022);
      batch.face(0xffffff,[x-0.44*d,1.58,z],[x+0.44*d,1.58,z],[x+0.44*d,1.89,z],[x-0.44*d,1.89,z],[0,0,1,1]);
    }
    const X = s.cabF ?? s.front-0.28;
    const Y = s.cabB ?? s.back+0.28;
    for (const d of sides) {
      const end = d>0 ? X-0.2 : Y+0.2;
      batch.face(0xffffff,[end,2.29,-0.51*d],[end,2.29,0.51*d],[end,2.59,0.51*d],[end,2.59,-0.51*d],[0,0,1,1]);
    }
    locations.set(s,batch.finish());
  }
  let mesh, key;
  function release() {
    const old = boards.get(key);
    if (old && --old.refs===0) {
      old.mat.map.dispose();
      old.mat.dispose();
      boards.delete(key);
    }
    key = null;
  }
  function destination(text='České dráhy') {
    const next = s.family+' '+text;
    if (next===key) return;
    release();
    key = next;
    if (!boards.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width=384; canvas.height=128;
      const c = canvas.getContext('2d');
      c.fillStyle='#111819'; c.fillRect(0,0,384,128);
      c.fillStyle='#ffab35'; c.font='bold 34px monospace';
      c.fillText(s.family==='regiojet' ? 'REGIOJET' : 'ČD   '+s.family.toUpperCase(),14,44,352);
      c.fillStyle='#ffe2a1'; c.font='bold 42px Arial'; c.fillText(text,14,103,352);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      boards.set(key,{refs:0,mat:new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide})});
    }
    const entry = boards.get(key);
    entry.refs++;
    if (!mesh) { mesh = new THREE.Mesh(locations.get(s),entry.mat); near.add(mesh); }
    mesh.material = entry.mat;
  }
  return {destination, dispose:release};
}
