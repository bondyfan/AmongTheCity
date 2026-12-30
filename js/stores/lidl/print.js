import * as T from 'three';
import { DEPT_NAME, goodById, priceAt } from '../catalog.js';
import { SIGN_STYLE } from '../signpaint.js';
import { chainById, hoursText } from '../chains.js';
import { lidlMark } from './identity.js';

// One sheet shared by furnished branches. Sign lettering, crate cards and
// shelf-edge prices are generated locally from the game catalogue.
const ink='#1c2023', red='#d90b19', blue='#0050aa', sun='#fff000';
const white='#fffef8', oak='#bd906a';
export const specials=['ponozky','zarovka'];
export const fruit=['jablka','rajcata','brambory','banany'];

function sheet() {
  const tiles={}, canvas=document.createElement('canvas');
  canvas.width=1536; canvas.height=1152;
  const g=canvas.getContext('2d');
  function fill(c,x,y,w,h) {
    g.fillStyle=c; g.fillRect(x,y,w,h);
  }
  function text(s,x,y,size,color=white,width=480,style='900') {
    g.font=style+' '+size+'px Arial, Helvetica, sans-serif';
    g.textBaseline='middle'; g.textAlign='center'; g.fillStyle=color;
    g.fillText(s,x,y,width);
  }
  function tile(id,x,y,w,h,color,paint) {
    g.save(); g.translate(x,y);
    g.beginPath(); g.rect(0,0,w,h); g.clip(); fill(color,0,0,w,h);
    paint(w,h); g.restore();
    tiles[id]=[(x+2)/canvas.width,1-(y+h-2)/canvas.height,(x+w-2)/canvas.width,1-(y+2)/canvas.height];
  }
  function mark(x,y,size) {
    g.save(); g.translate(x,y); g.scale(size/256,size/256);
    if(SIGN_STYLE.logos==='drawn') lidlMark(g);
    else { fill(blue,0,0,256,256); text('Lidl',128,133,98,white); }
    g.restore();
  }
  function timber(w,h) {
    for(let i=0;i<w;i+=3) fill('rgba(87,38,10,'+(.065+.055*Math.sin(i*i))+')',i,0,2,h);
    for(let i=60;i<w;i+=121) fill('#39200e48',i,0,2,h);
    const shine=g.createLinearGradient(0,0,0,h);
    shine.addColorStop(0,'#42230355'); shine.addColorStop(.45,'#ffecce55'); shine.addColorStop(1,'#48250540');
    fill(shine,0,0,w,h);
  }
  tile('mark',0,0,320,320,blue,()=>mark(0,0,320));
  tile('oven',320,0,704,160,oak,(w,h)=>{
    timber(w,h);
    g.shadowColor='#43230c';g.shadowBlur=6;g.shadowOffsetY=3;
    text('PŘÍMO Z PECE',352,62,81,white,618);
    text('teplé  ·  voňavé  ·  křupavé',352,121,35,white,530,'italic bold');
  });
  tile('ear',1024,0,256,160,'#201e1c',()=>{
    g.strokeStyle=white;g.lineWidth=5;g.beginPath();g.ellipse(128,80,85,58,0,0,7);g.stroke();
    g.beginPath();g.moveTo(77,106);g.lineTo(170,52);g.stroke();
    for(let i=0;i<5;i++) for(const j of [-1,1]) {
      g.fillStyle=white;g.beginPath();g.ellipse(91+i*16+5*j,90-i*9+12*j,14,5,j===1?.06:-1.17,0,7);g.fill();
    }
  });
  tile('wood',1280,0,256,160,oak,timber);
  tile('market',320,160,640,160,'#203d30',()=>{
    fill('#8bad47',0,144,640,16);
    text('OVOCE A ZELENINA',320,66,59,white,567);
    text('ČERSTVĚ KAŽDÝ DEN',320,116,24,'#e1edaf');
  });
  tile('self',960,160,576,160,ink,()=>{
    mark(26,22,116);text('Samoobslužné',353,56,48,white,370); text('POKLADNY',353,112,54,white,367);
  });
  Object.entries(DEPT_NAME).forEach(([id,label],i)=>{
    tile(id,i%3*512,320+Math.floor(i/3)*80,512,80,ink,()=>{
      text(label.toUpperCase(),256,43,43,white,459);
      fill('#646462',0,73,512,3);
    });
  });
  tile('action',0,640,384,100,red,()=>{
    text('AKCE',192,53,78);
  });
  tile('till',384,640,384,100,ink,()=>{
    text('POKLADNY',192,54,55,white,330);
  });
  tile('welcome',768,640,512,100,blue,()=>{
    mark(12,9,82);text('Vítejte v Lidlu',295,54,52,white,377);
  });
  tile('exit',1280,640,256,100,'#087550',()=>{
    text('VÝCHOD',128,53,44,white,214);
  });
  [...fruit,...specials,'rohlik','chleb'].forEach((id,i)=>{
    const gds=goodById(id);
    tile(id,i*192,740,192,132,i<4?white:sun,()=>{
      fill(i<4?'#335f32':red,0,0,192,34);
      text(gds.name,96,18,21,white,174);
      const [kc,h]=priceAt('lidl',gds).toFixed(2).split('.');
      text(kc,78,87,83,ink,94);
      text(h,150,65,41,ink,53);text('Kč',150,103,23,ink);
    });
  });
  for(let i=0;i<5;i++) tile('n'+i,104*i,872,104,152,blue,()=>{
    fill(sun,0,135,104,17);text(String(i+1),52,73,111);
  });
  tile('kiosk-screen',520,872,256,152,'#093d77',()=>{
    mark(11,14,74);text('Lidl Plus',167,51,32,white,132);
    fill('#fbf9ed',13,102,230,38);text('Začít nákup',128,121,25,ink,209);
  });
  tile('week',776,872,504,152,red,()=>{
    mark(18,16,120);text('NABÍDKA',313,49,53);text('TÝDNE',313,110,66,sun);
  });
  tile('poster',1280,872,256,152,'#0060a9',()=>{
    mark(23,26,99);text('Plus',185,81,52,sun,113);
  });
  const hours=hoursText(chainById('lidl'));
  tile('times',0,1024,432,128,ink,()=>{
    text('PO – NE',216,31,37,white,377);
    text(hours,216,85,61,white,382);
  });
  tile('hours',432,1024,136,128,ink,()=>{
    fill(blue,0,0,136,40);text('Lidl',68,21,28);
    text('PO – NE',68,62,20,white,114);
    text(hours,68,95,21,white,114);
  });
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return {tiles,texture,label:'Lidl'};
}

let atlas=null,refs=0;
export function acquireArt() {
  atlas ??= sheet();
  refs++;
  return atlas;
}
export function releaseArt() {
  if(--refs===0) {atlas.texture.dispose(); atlas=null;}
}
