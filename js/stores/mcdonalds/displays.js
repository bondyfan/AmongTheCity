import * as T from 'three';
import { foodIndex,photoSheet } from './products.js';
import { arches } from '../logodraw.js';
import { menuOf } from '../catalog.js';
import { regionId } from '../../regions.js';

const green='#00563e',gold='#ffbc0d',black='#171915',white='#ffffff';
const menu=menuOf('mcdonalds');
const sheets=new Map();
export const language=()=>regionId()==='be-liege'?'fr':'cs';

function label(g,value,x,y,size,ink=black,max=610,weight=800) {
  g.fillStyle=ink;
  g.font=weight+' '+size+'px Arial, Helvetica, sans-serif';
  g.textAlign='center';
  g.textBaseline='middle';
  g.fillText(value,x,y,max);
}
function rect(g,color,x,y,w,h) {
  g.fillStyle=color;
  g.fillRect(x,y,w,h);
}

function food(g,img,id,x,y,w) {
  const idx=foodIndex(id);
  if(!img||idx<0)return;
  const s=img.naturalWidth/3;
  g.save();
  g.globalCompositeOperation='multiply';
  g.drawImage(img,s*(idx%3),s*Math.floor(idx/3),s,s,x-w/2,y-w/2,w,w);
  g.restore();
}

function page(g,idx,img,fr) {
  const sections=[['Big Mac',['bigmac']],['Burgery',['cheese','mcchicken']],
    ['Chicken McNuggets',['nuggets6']],['Happy Meal',['happy']],
    [fr?'Accompagnements':'K jídlu',['hranolky','cola']],['McCafé',['capp','mcflurry']]];
  const [title,ids]=sections[idx];
  const hero=ids.length===1;
  rect(g,hero?gold:white,0,0,672,368);
  if(hero) {
    const item=menu.find(p=>p.id===ids[0]);
    g.fillStyle=white;g.beginPath();g.arc(470,208,239,0,2*Math.PI);g.fill();
    food(g,img,item.id,469,188,336);
    arches(g,118,63,59,48,black);
    label(g,item.id==='nuggets6'?'McNuggets':title,124,159,55,black,215,900);
    if(item.id==='nuggets6')label(g,fr?'6 pièces':'6 kusů',119,202,26);
    label(g,item.price+' Kč',115,272,46,black,191);
    return;
  }
  rect(g,idx===5?'#423329':green,0,0,672,61);
  label(g,idx===1&&fr?'Burgers':title,336,32,38,white);
  ids.forEach((id,i)=>{
    const item=menu.find(p=>p.id===id),x=168+i*336;
    food(g,img,id,x,166,200);
    const name=fr&&id==='hranolky'?'Frites':item.name;
    label(g,name,x,286,30,black,302);
    label(g,item.price+' Kč',x,332,34,green);
  });
}

function kiosk(g,idx,img,fr) {
  rect(g,green,0,0,470,900);
  arches(g,235,104,121,102,gold);
  label(g,fr?'Bienvenue':'Vítejte',235,240,66,white,410);
  label(g,fr?'chez McDonald’s':'v McDonald’s',235,302,43,white);
  g.fillStyle=white;g.beginPath();g.arc(235,593,242,0,2*Math.PI);g.fill();
  food(g,img,idx?'mcchicken':'bigmac',235,553,376);
  rect(g,green,0,753,470,147);
  rect(g,gold,26,786,418,84);
  label(g,fr?'Commander':'Objednat zde',235,831,39,black,392);
}

// The menu and the print graphics share one immutable layout for the chain.
// The first nearby restaurant requests the local food atlas.
export function graphics(lang=language()) {
  if(sheets.has(lang))return sheets.get(lang);
  const c=document.createElement('canvas');c.width=c.height=2048;
  const g=c.getContext('2d'),texture=new T.CanvasTexture(c),tiles={};
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const fr=lang==='fr';
  function tile(id,x,y,w,h,paint) {
    tiles[id]=[(x+2)/2048,1-(y+h-2)/2048,(x+w-2)/2048,1-(y+2)/2048];
    g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();
    paint();g.restore();
  }
  function draw(img) {
    for(let i=0;i<6;i++)tile('menu'+i,680*(i%3),Math.floor(i/3)*376,672,368,()=>page(g,i,img,fr));
    for(let i=0;i<2;i++)tile('kiosk'+i,i*480,1080,470,900,()=>kiosk(g,i,img,fr));
    texture.needsUpdate=true;
  }
  tile('sign',0,756,1280,302,()=>{
    rect(g,'#181917',0,0,1280,302);
    arches(g,166,148,195,166,gold);
    label(g,"McDonald’s",767,158,181,white,919,900);
  });
  const labels={pay:fr?'COMMANDER':'OBJEDNÁVKY',collect:fr?'RETRAIT':'VÝDEJ',cafe:'McCafé',bin:fr?'MERCI':'DĚKUJEME'};
  Object.entries(labels).forEach(([id,title],i)=>tile(id,1290,753+i*131,752,124,()=>{
    rect(g,black,0,0,752,124);
    if(id==='cafe') {
      g.fillStyle=white;g.font='italic bold 109px Georgia, serif';g.textAlign='center';g.fillText(title,376,101);
    } else label(g,title,376,67,81,white,712);
  }));
  tile('arches',965,1080,288,277,()=>{
    rect(g,green,0,0,288,277);arches(g,144,133,203,177,gold);
  });
  tile('till',1266,1290,360,232,()=>{
    rect(g,green,0,0,360,232);arches(g,180,91,99,84,gold);
    label(g,'McDonald’s',180,177,30,white);
  });
  // Line drawings on charcoal panels, as in the Czech dining rooms.
  for(let i=0;i<2;i++)tile('print'+i,967+i*532,1532,526,506,()=>{
    rect(g,'#191a19',0,0,526,506);
    g.strokeStyle='#eee6d4';g.lineWidth=7;g.lineJoin='round';g.lineCap='round';
    g.strokeRect(12,12,502,482);
    if(i===0) {
      g.beginPath();g.moveTo(81,215);g.bezierCurveTo(89,41,437,41,445,215);g.closePath();g.stroke();
      for(let j=0;j<23;j++){const x=150+j*41%228,y=135+j*19%59;g.beginPath();g.moveTo(x,y);g.lineTo(x+6,y-4);g.stroke();}
      g.beginPath();g.moveTo(89,245);
      for(let x=90;x<427;x+=43)g.bezierCurveTo(x+5,213,x+34,279,x+43,245);
      g.stroke();g.strokeRect(82,275,361,42);
      g.beginPath();g.moveTo(86,348);g.quadraticCurveTo(96,406,151,407);g.lineTo(367,407);
      g.quadraticCurveTo(431,405,441,348);g.closePath();g.stroke();
    } else {
      for(let j=0;j<9;j++){g.save();g.translate(148+29*j,223);g.rotate((j-4)*.078);g.strokeRect(-11,-95-j*37%70,22,106+j*37%70);g.restore();}
      g.beginPath();g.moveTo(118,228);g.quadraticCurveTo(260,307,407,228);g.lineTo(368,418);g.lineTo(158,418);g.closePath();g.stroke();
      arches(g,263,338,83,70,'#eee6d4');
    }
  });
  draw(null);
  if(typeof Image!=='undefined'){
    const img=new Image();
    img.onload=()=>draw(img);
    img.src=photoSheet;
  }
  const sheet={texture,tiles};
  sheets.set(lang,sheet);
  return sheet;
}

// One small live screen per kitchen. Redraw only on a ticket transition.
export function tickets(lang=language()) {
  const c=document.createElement('canvas');c.width=640;c.height=352;
  const g=c.getContext('2d'),texture=new T.CanvasTexture(c),fr=lang==='fr';
  texture.colorSpace=T.SRGBColorSpace;
  let previous;
  function show(order,key,now) {
    const n=order?.store===key && order?.state==='cooking' && !order.drive?order.number:0;
    const ready=n && order.ready(now);
    const next=ready?-n:n;
    if(next===previous)return;
    previous=next;
    rect(g,black,0,0,640,352);
    rect(g,'#30332e',0,0,320,78);rect(g,green,320,0,320,78);
    label(g,fr?'En préparation':'Připravujeme',160,40,36,white,295);
    label(g,fr?'Prêtes':'K vyzvednutí',480,40,36,white,295);
    rect(g,'#525656',318,78,3,274);
    label(g,n&&!ready?String(n):'···',160,179,93,white,290);
    label(g,ready?String(n):'···',480,179,93,'#9bdf93',290);
    label(g,fr?'Bon appétit !':'Dobrou chuť!',320,308,32,gold);
    texture.needsUpdate=true;
  }
  show(null);
  return {texture,show};
}
