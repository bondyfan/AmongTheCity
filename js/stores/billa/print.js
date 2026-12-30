// Procedural produce illustrations. Prices are read from the same shelf
// catalogue as the till, independent of campaigns on the real chain's site.
import { word } from './letters.js';
import { goodById, priceAt } from '../catalog.js';

export const green='#123e37', sun='#ffce0c', red='#d81724', paper='#fffaf0';
export function rect(g,c,x,y,w,h) {
  g.fillStyle=c; g.fillRect(x,y,w,h);
}
export function type(g,text,x,y,size,c,max,weight=800) {
  g.fillStyle=c;
  g.font=weight+' '+size+'px Arial, Helvetica, sans-serif';
  g.textAlign='center';g.textBaseline='middle';
  g.fillText(text,x,y,max);
}

function ellipse(g,c,x,y,w,h,r=0) {
  g.fillStyle=c; g.beginPath();g.ellipse(x,y,w,h,r,0,Math.PI*2);g.fill();
}
export function apple(g,x,y,r,lime=false) {
  g.save();g.translate(x,y);g.scale(r,r);
  ellipse(g,'rgba(61,29,6,.22)',0,.89,1,.15);
  const a=g.createRadialGradient(-.36,-.44,.05,.22,.11,1.1);
  a.addColorStop(0,lime?'#e7fa53':'#ffb16c');a.addColorStop(.42,lime?'#96bc20':'#ed2519');
  a.addColorStop(.86,lime?'#63831b':'#9d1118');a.addColorStop(1,lime?'#c2bb24':'#52041a');
  for(const s of [-1,1]) ellipse(g,a,s*.29,0,.65,.89,s*.23);
  ellipse(g,'#623b1f',.03,-.83,.04,.32,.38);
  ellipse(g,'#327124',.4,-.92,.41,.13,-.41);
  ellipse(g,'rgba(255,255,255,.55)',-.55,-.49,.18,.066,-.78);
  g.restore();
}
export function loaf(g,x,y,r) {
  g.save();g.translate(x,y);g.scale(r,r);g.rotate(-.43);
  const a=g.createLinearGradient(0,-.55,0,.55);
  a.addColorStop(0,'#ffecae');a.addColorStop(.35,'#eb9d36');a.addColorStop(.84,'#964308');a.addColorStop(1,'#482113');
  ellipse(g,a,0,0,1,.53);
  for(let i=-2;i<=2;i++) {
    ellipse(g,'#854414',i*.31,-.12,.071,.32,-.44);
    ellipse(g,'#f8cb7f',i*.31+.04,-.16,.056,.29,-.44);
  }
  g.restore();
}
export function price(g,id,x,y,w) {
  const item=goodById(id);
  const [whole,cents]=priceAt('billa',item).toFixed(2).split('.');
  rect(g,paper,x-w/2,y-w*.36,w,w*.72);
  rect(g,red,x-w/2,y-w*.36,w,w*.21);
  type(g,item.name,x,y-w*.245,w*.126,'white',w*.96);
  type(g,whole,x-w*.1,y+w*.13,w*.54,'#221716',w*.65,900);
  type(g,cents,x+w*.315,y+.015*w,.23*w,'#221716',w*.25,900);
  type(g,'Kč',x+w*.31,y+w*.2,.125*w,'#221716',w*.21);
}
export function facadePrint(g,id,x,y,w,h,hours) {
  if(id==='hours') {
    g.setTransform(w/205,0,0,h/256,x,y);
    rect(g,'#242929',0,0,205,256);
    word(g,102.5,50,44);
    rect(g,sun,14,92,177,3);
    type(g,'OTEVŘENO',102.5,122,31,paper,183);
    type(g,'PO – NE',102.5,160,29,paper,180);
    type(g,hours,102.5,211,38,sun,188);
    return;
  }
  if(id==='welcome') {
    g.setTransform(w/720,0,0,h/75,x,y);
    rect(g,sun,0,0,720,75);type(g,'PŘÍJEMNÝ NÁKUP!',360,41,49,green,662);
    return;
  }
  g.setTransform(w/768,0,0,h/360,x,y);
  rect(g,sun,0,0,768,360);
  rect(g,red,0,0,253,360);
  type(g,'NAŠE',127,91,67,paper,202,900);
  type(g,'CENA',127,168,79,sun,204,900);
  word(g,126,287,54);
  ellipse(g,'#ffe974',492,185,217,155);
  apple(g,387,123,76,true);apple(g,343,186,74);apple(g,450,179,73);
  loaf(g,609,182,117);loaf(g,598,114,105);
  price(g,'jablka',421,278,164);price(g,'chleb',641,278,164);
  word(g,678,36,36,'#fff');
}
