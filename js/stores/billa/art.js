import * as T from 'three';
import { DEPT_NAME } from '../catalog.js';
import { word } from './letters.js';
import { apple,loaf,price,rect,type,green,paper,sun,red } from './print.js';

// Reuse across nearby stores, release the sheet with the last furnished room.
let atlas, users=0;
function make() {
  const canvas=document.createElement('canvas'), tiles={};
  canvas.width=1536;canvas.height=1024;
  const g=canvas.getContext('2d');
  function tile(id,x,y,w,h,bg,draw) {
    g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();
    rect(g,bg,0,0,w,h);draw(w,h);g.restore();
    tiles[id]=[(x+2)/canvas.width,1-(y+h-2)/canvas.height,(x+w-2)/canvas.width,1-(y+2)/canvas.height];
  }
  for(const [i,[id,name]] of Object.entries(DEPT_NAME).entries()) {
    tile(id,i%3*512,Math.floor(i/3)*86,512,86,paper,w=>{
      rect(g,sun,0,0,14,86);
      type(g,name,w*.5+4,44,55,green,464);
    });
  }
  tile('fresh',0,344,608,176,green,()=>{
    apple(g,542,86,67,true);apple(g,454,125,66);
    type(g,'Ovoce a zelenina',215,73,55,paper,378);
    type(g,'ČESKÁ FARMA',211,124,27,'#f9ce38',295);
  });
  tile('bread',608,344,480,176,'#63341f',()=>{
    loaf(g,379,93,91);
    type(g,'Pečivo',147,75,73,paper,259);
    type(g,'Z NAŠÍ PEKÁRNY',147,130,24,'#ffd77c',249);
  });
  tile('self',1088,344,448,176,green,()=>{
    type(g,'Samoobslužné',224,56,48,paper,410);
    type(g,'pokladny',224,118,62,paper,410);
  });
  for(let i=0;i<5;i++)tile('lane'+i,104*i,520,104,144,'#edc28e',()=>{
    for(let j=0;j<45;j++)rect(g,'#82523410',j*2.35,0,1,144);
    type(g,String(i+1),52,80,138,green,69);
  });
  tile('brand',520,520,368,144,sun,()=>word(g,184,72,86,'#fff'));
  tile('wood',888,520,336,144,'#d7ad79',()=>{
    word(g,168,72,76,'#432d1d');
    for(let j=0;j<3;j++)rect(g,'#734d30',0,16+55*j,336,3);
  });
  tile('screen',1224,520,312,144,'#163630',()=>{
    word(g,156,45,46,sun);
    type(g,'Začít nákup',156,105,31,paper,269);
  });
  for(const [i,id] of ['jablka','rajcata','chleb','mleko','rohlik'].entries())
    tile(id,i*172,664,172,128,'#fff',()=>price(g,id,86,64,172));
  tile('club',860,664,336,128,red,()=>{
    word(g,123,64,55);type(g,'klub',270,72,51,paper,100);
  });
  tile('promo',1196,664,340,128,sun,()=>{
    type(g,'NAŠE CENA',170,66,59,red,314,900);
  });
  for(let i=0;i<3;i++)tile('glass'+i,512*i,792,512,232,i===1?'#583c23':'#234938',()=>{
    if(i===1) {loaf(g,141,126,142);loaf(g,314,90,134);}
    else for(let j=0;j<9;j++)apple(g,(j%5)*117+41+(j>4?54:0),j<5?59:185,70,(i===2)!==(j%3===0));
    rect(g,sun,273,120,239,112);
    type(g,['ČERSTVÉ','VOŇAVÉ','KVALITNÍ'][i],391,178,42,green,210);
  });
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return {label:'BILLA',tiles,texture};
}
export function graphics() {
  atlas ??= make(); users++;
  return atlas;
}
export function releaseGraphics() {
  if(--users===0) {atlas.texture.dispose();atlas=null;}
}
