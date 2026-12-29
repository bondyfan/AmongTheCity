import * as THREE from 'three';
import { Soup, drape, rect } from './carbody.js';
import { bonnetStar } from './police-emblem.js';
import { deferSheet } from './loading/mobile-sheet.js';
import { halfColumns, tailRows } from './patrol-octavia.js';

const BLUE = '#0755af', YELLOW = '#e2f51a', BLACK = '#16191e';
const scale=440, sideH=332;
const hood=[18,692,684,307], bumper=[1620,730,396,80], frontBadge=[1704,842,150,150];
const rearX=1154, rearY=673, rearScale=724;

function lettering(g,label,x,y,size,color,width) {
  g.fillStyle=color;
  g.textAlign='center';
  g.textBaseline='middle';
  g.font='bold '+size+'px Arial, sans-serif';
  g.save();
  g.translate(x,y);
  g.scale(width/Math.max(1,g.measureText(label).width),1);
  g.fillText(label,0,0);
  g.restore();
}

function stripe(g,x,y,w,h,skew,color) {
  g.beginPath();
  g.moveTo(x,y); g.lineTo(x+w,y); g.lineTo(x+w+skew,y+h); g.lineTo(x+skew,y+h);
  g.closePath();
  g.fillStyle=color;
  g.fill();
}

// Work towards the rear on both doors. Only the glyphs change direction.
function flank(g,right) {
  g.save();
  g.translate(0,right ? sideH : 0);
  const u=z=>(z+2.25)*scale;
  const band=g.createLinearGradient(0,20,0,84);
  band.addColorStop(0,'#1368c1'); band.addColorStop(.63,BLUE); band.addColorStop(1,'#06489c');
  g.fillStyle=band;
  g.fillRect(u(-1.63),21,u(2.151)-u(-1.63),57);
  g.clearRect(u(-1.77),21,90,57);
  for(let i=0;i<4;i++) stripe(g,u(-2.234)+i*69,21,65,57,28,i%2?YELLOW:band);
  for(let i=0;i<2;i++) stripe(g,u(-2.157)+i*68,83,64,153,16,i?YELLOW:BLUE);
  for(let i=0;i<5;i++) {
    const x=u(.704)+i*66, color=i%2 ? YELLOW : BLUE;
    stripe(g,x,21,62,57,-31,color);
    stripe(g,x-34,83,62,147,-83,color);
    stripe(g,x-119,234,62,59,-32,color);
  }
  g.save();
  g.translate(u(-.193),0); g.scale(right?-1:1,1);
  lettering(g,'POMÁHAT A CHRÁNIT',right?61:-61,51,28,'#fff',278);
  lettering(g,'POLICIE',0,152,109,BLACK,395);
  g.restore();
  g.save();
  g.translate(u(1.879),50); g.scale(right?-1:1,1);
  lettering(g,'158',21,2,43,'#fff',81);
  g.lineWidth=3; g.strokeStyle='white'; g.beginPath(); g.arc(-45,0,18,0,2*Math.PI); g.stroke();
  g.translate(-45,0); g.rotate(.48); g.fillStyle='white';
  g.fillRect(-6,-11,6,22); g.fillRect(-6,-12,11,6); g.fillRect(-6,6,11,6);
  g.restore();
  // Clear the recess behind each physical grip and the three shut lines.
  for(const z of [.137,1.15]) g.clearRect(u(z-.09),30,80,25);
  for(const z of [-.719,.33,1.35]) g.clearRect(u(z)-1.5,0,3,sideH);
  if(right) {
    // Fuel door over the right rear arch, across the printed band.
    g.beginPath();
    g.roundRect(u(1.38),18,87,73,9);
    g.strokeStyle='#4e5965'; g.lineWidth=2.5; g.stroke();
  }
  g.restore();
}

// Chrome on black, shared by the sloping bonnet and the upright hatch.
function roundel(g,x,y,r) {
  g.save();
  g.translate(x,y);
  g.scale(r/50,r/50);
  const chrome=g.createLinearGradient(0,-50,0,50);
  for(const [t,col] of [[0,'#949ca6'],[.37,'#fafafa'],[.56,'#73818c'],[1,'#e1e9ee']]) chrome.addColorStop(t,col);
  const disc=(r,fill)=>{
    g.beginPath(); g.arc(0,0,r,0,Math.PI*2); g.fillStyle=fill; g.fill();
  };
  disc(50,'#13161b'); disc(47,chrome); disc(41,'#0e1114');
  g.beginPath(); g.moveTo(-26,12); g.lineTo(-14,12);
  g.quadraticCurveTo(-15,0,-34,-6);
  g.lineTo(-28,-17); g.lineTo(-12,-11); g.lineTo(-22,-24); g.lineTo(-14,-31);
  g.lineTo(0,-17); g.lineTo(-5,-35); g.lineTo(6,-35);
  g.quadraticCurveTo(26,-22,14,12);
  g.lineTo(20,12); g.lineTo(18,6); g.lineTo(34,17); g.lineTo(18,29);
  g.lineTo(20,22); g.lineTo(-27,22); g.lineTo(-22,17); g.closePath();
  g.fillStyle=chrome; g.fill();
  g.translate(7,-3); disc(5,'#12171c');
  g.restore();
}

function tailgate(g) {
  // Three separate strips. Leave metal around the roundel, plate and folds.
  g.save(); g.translate(rearX,rearY); g.scale(rearScale,rearScale);
  stripe(g,-.564,.026,.48,.116,-.061,BLUE);
  stripe(g,.135,.026,.429,.116,-.058,BLUE);
  stripe(g,-.545,.177,.26,.159,-.004,BLUE);
  stripe(g,.29,.177,.25,.159,-.004,BLUE);
  stripe(g,-.52,.363,1.04,.103,0,BLUE);
  stripe(g,-.375,.026,.112,.116,-.063,YELLOW);
  stripe(g,-.432,.177,.103,.159,-.087,YELLOW);
  stripe(g,-.388,.363,.115,.103,-.057,YELLOW);
  g.restore();
  lettering(g,'POLICIE',rearX+rearScale*.32,rearY+64,66,YELLOW,245);
  roundel(g,rearX,rearY+65,36);
}

function atlas() {
  if(typeof document==='undefined') return null;
  const canvas=document.createElement('canvas');
  canvas.width=2048; canvas.height=1024;
  const g=canvas.getContext('2d');
  if(!g) return null;
  const map=new THREE.CanvasTexture(canvas);
  if(!deferSheet(map, paintPatrol)) paintPatrol(g);
  map.flipY=false;
  map.anisotropy=8;
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

function paintPatrol(g) {
  flank(g,false); flank(g,true); tailgate(g);
  g.save();
  g.translate(hood[0]+hood[2]/2,hood[1]);
  g.scale(1,.75);
  bonnetStar(g,0,118,92);
  lettering(g,'POLICIE',0,298,124,BLACK,516);
  g.restore();
  g.save(); g.translate(bumper[0],bumper[1]);
  lettering(g,'E 04 158',198,40,78,BLACK,360);
  g.restore();
  roundel(g,frontBadge[0]+75,frontBadge[1]+75,70);
}

// One shared draw. Follow the actual door creases, tailgate stamp and hood.
export function patrolMarkings(shape) {
  const soup=new Soup(), uv=[];
  function pixel(x,y) { uv.push(x/2048,y/1024); }
  // Use the hull rings, including the actual arch cuts. Intermediate door
  // sections would move the film away from the straight panel underneath.
  const zs=shape.panelZs?.filter(z=>z<2.14) ??
    Array.from({length:74},(_,i)=>shape.z0+(2.14-shape.z0)*i/74);
  for(const s of [-1,1]) {
    let prev;
    for(const z of [...zs,2.152]) {
      const top=shape.fHi(z)-.025;
      let bottom=Math.max(shape.fLo(z)+.014,top-.707);
      for(const axle of shape.arches) {
        const d=z-axle,R=shape.R+.013;
        if(Math.abs(d)<shape.R-1e-6) bottom=Math.max(bottom,shape.wheelR+Math.sqrt(R*R-d*d));
      }
      const row=[],ys=[top];
      for(let k=6;k>=2;k--) ys.push(Math.max(bottom,shape.edgeAt(z,k)[1]));
      ys.push(bottom);
      for(let j=0;j<ys.length;j++) {
        const y=ys[j];
        row.push(soup.v(s*(shape.halfAt(z,y)+.005),y,z));
        pixel((z+2.25)*scale,(s>0?sideH:0)+(top-y)*scale);
        // The hull visits the two sides in opposite orders. Matching each
        // diagonal matters where a long, twisted shoulder crosses the film.
        if(prev && j) {
          if(s>0) soup.quad(prev[j],prev[j-1],row[j-1],row[j],s,0,0);
          else soup.quad(prev[j-1],prev[j],row[j],row[j-1],s,0,0);
        }
      }
      prev=row;
    }
  }
  let prev;
  for (const y of tailRows) {
    if (y<.542) continue;
    const w=shape.halfAt(shape.z1,y),row=[];
    for(let i=1-halfColumns;i<halfColumns;i++) {
      const x=Math.max(-.58,Math.min(.58,i*w/halfColumns));
      row.push(soup.v(x,y,shape.z1+.0035));
      pixel(rearX+x*rearScale,rearY+(1.02-y)*rearScale);
      const j=row.length-1;
      if(prev && j) soup.quad(prev[j-1],prev[j],row[j],row[j-1],0,0,1);
    }
    prev=row;
  }
  function panel(view,x0,y0,x1,y1,[x,y,w,h],eps=.005,step=.15) {
    const first=soup.p.length;
    drape(soup,shape,view,rect(x0,y0,x1,y1),null,{eps,h:step,hu:Math.min(step,.136),zs:shape.panelZs});
    for(let k=first;k<soup.p.length;k+=3) {
      const u=(soup.p[k]-x0)/(x1-x0),v=(soup.p[k+(view==='top'?2:1)]-y0)/(y1-y0);
      pixel(x+w*(1-u),y+h*(1-v));
    }
  }
  panel('top',-.683,-2.115,.683,-.922,hood);
  panel('front',-.671,.463,-.483,.516,bumper,.007,.046);
  panel('front',-.051,.671,.051,.77,frontBadge,.014,.021);
  const livery=soup.warp(shape.warp).build();
  livery.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const map=atlas();
  const liveryMat=new THREE.MeshStandardMaterial({
    map,visible:!!map,alphaTest:.39,roughness:.27,metalness:.12,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  });
  return {livery,liveryMat};
}
