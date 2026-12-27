import { alzaLogo } from './logo.js';

const dark='#1b2028', blue='#0457a5', green='#b5e32c', white='#ffffff';
function rect(g,color,x,y,w,h) {
  g.fillStyle=color;
  g.fillRect(x,y,w,h);
}

function text(g,s,x,y,h,c=white,w=1000,weight=800) {
  g.font=weight+' '+h+'px "Avenir Next",Arial,sans-serif';
  g.textBaseline='middle';
  g.textAlign='center';
  g.fillStyle=c;
  g.fillText(s,x,y,w);
}

function packet(g,i) {
  const bg=['#e3bf8a','#f7f7f2','#fafafa','#222839','#e0b583','#f7f7f2'][i];
  const ink=i===3 ? '#ffffff' : dark;
  const accent=[dark,blue,'#a8cd26','#d62037','#473b2b','#009fc5'][i];
  rect(g,bg,0,0,128,192);
  rect(g,accent,0,0,128,20);
  text(g,['POWER','audio','AlzaGuard','FLASH','POWER','USB-C'][i],64,11,14,white,108);
  g.lineWidth=7;
  g.lineCap='round';
  g.strokeStyle=ink;
  g.fillStyle=ink;
  if (i===0 || i===5) {
    for(let n=0;n<3;n++) {
      g.beginPath();
      g.ellipse(62,95,32+n*5,37+n*5,.32,-1,4.7);
      g.stroke();
    }
    rect(g,ink,84,38,12,26);
    rect(g,'#aaacaf',86,31,8,8);
  } else if (i===1) {
    g.beginPath();
    g.arc(64,93,42,Math.PI,2*Math.PI);
    g.stroke();
    for(const x of [30,98]){
      g.beginPath();
      g.ellipse(x,110,15,28,x===30?-.38:.38,0,7);
      g.fill();
    }
  } else if (i===2) {
    g.beginPath();
    g.roundRect(31,35,66,108,11);
    g.stroke();
    rect(g,ink,39,43,22,22);
    rect(g,'#cef05d',48,87,32,31);
  } else if (i===3) {
    rect(g,'#0d1016',24,54,80,74);
    rect(g,accent,28,61,72,49);
    text(g,'128',64,86,33);
    text(g,'GB',64,119,13);
  } else {
    rect(g,'#303336',26,73,76,58);
    rect(g,'#8e8d8a',37,44,9,29);
    rect(g,'#8e8d8a',77,44,9,29);
    text(g,'65 W',64,101,19);
  }
  rect(g,'#ffffff',19,159,90,25);
  for(let n=0;n<23;n++) rect(g,dark,23+n*3.5,162,1+(n%3===0),18);
}

function payScreen(g,cash) {
  const grad=g.createLinearGradient(0,0,320,256);
  grad.addColorStop(0,'#def150');
  grad.addColorStop(1,'#82c326');
  rect(g,grad,0,0,320,256);
  if(cash) {
    text(g,'Zadejte číslo objednávky',160,35,18,dark,300);
    for(let i=0;i<12;i++){
      const x=88+i%3*49,y=64+Math.floor(i/3)*40;
      rect(g,i===11?'#28751c':white,x,y,45,36);
      text(g,'123456789←0✓'[i],x+22,y+18,18,i===11?white:dark);
    }
  } else {
    for(const [x,caption,icon] of [[22,'Vyzvednout','↓'],[165,'Nakoupit','+']]){
      rect(g,white,x,53,132,147);
      rect(g,dark,x+40,85,52,48);
      text(g,icon,x+66,108,34);
      text(g,caption,x+66,167,16,dark);
    }
  }
}

function queue(g,desks) {
  rect(g,'#103456',0,0,512,300);
  rect(g,blue,0,0,512,55);
  text(g,'Objednávka',148,29,25);
  text(g,'Přepážka',400,29,25);
  for(let i=0;i<3;i++) {
    rect(g,i===0?green:i===1?'#174272':'#11375c',0,56+i*82,512,80);
    text(g,[143,141,139][i],148,98+i*82,53,i?white:dark);
    text(g,'→',276,96+i*82,36,i?white:dark);
    text(g,1+i%desks,402,98+i*82,53,i?white:dark);
  }
}

function label(g,i) {
  text(g,'CZ   '+ (82926+i*371),64,17,14,dark);
  for(let n=0;n<31;n++) rect(g,dark,8+n*3.6,32,1+(n%3===i%3),30);
  text(g,'P'+(110+i*8)+'   /   01',64,77,14,dark);
}

export function printSheet(desks,corner) {
  const canvas=document.createElement('canvas'), size=2048;
  canvas.width=canvas.height=size;
  const g=canvas.getContext('2d'), tiles={};
  let x=0,y=0,line=0;
  function tile(id,w,h,color,paint) {
    if (x+w+8>size) { y+=line; line=x=0; }
    if (y+h+8>size) throw Error('Alza print sheet overflow');
    g.save();
    g.translate(x+4,y+4);
    rect(g,color,-4,-4,w+8,h+8);
    paint();
    g.restore();
    tiles[id]=[(x+4)/size,1-(y+h+4)/size,(x+w+4)/size,1-(y+4)/size];
    line=Math.max(line,h+8);
    x+=w+8;
  }
  tile('logo',920,244,'#e7e7e6',()=>alzaLogo(g,920,244,false,'#10141d','#e7e7e6'));
  tile('pickup',960,220,dark,()=>{
    text(g,'Výdej zboží',480,84,104,white,875);
    text(g,'Goods Pickup',480,173,47,'#d7e2ee',780,500);
  });
  tile('queue',512,300,dark,()=>queue(g,desks));
  for (const cash of [true,false]) tile('screen'+Number(cash),320,256,green,()=>payScreen(g,cash));
  for (let i=0;i<2;i++) tile('pay'+i,104,580,dark,()=>{
    g.translate(52,290); g.rotate(-Math.PI/2);
    text(g,i?'CASH PAYMENT':'CARD PAYMENT',0,-26,29,'#cccccc',548,500);
    text(g,i?'PLATBA HOTOVĚ':'PLATBA KARTOU',0,19,49,white,548);
  });
  tile('terminal',424,110,'#b9bec5',()=>text(g,'alza PayBox',212,60,65,dark,388,'italic 900'));
  tile('warehouse',512,112,blue,()=>text(g,'SKLAD',256,60,74));
  for(const [id,title] of ['Příslušenství','Skla a kryty','Kabely','Sluchátka','Nabíječky','Paměťové karty'].entries())
    tile('section'+id,448,76,dark,()=>text(g,title,224,40,44,white,407));
  for(let i=0;i<6;i++) {
    tile('pack'+i,128,192,white,()=>packet(g,i));
    tile('label'+i,128,94,white,()=>label(g,i));
    tile('price'+i,120,56,i===3?'#ffe04c':white,()=>{
      if(i===3) rect(g,'#cb132b',0,0,120,12);
      text(g,[249,599,399,299,749,179][i]+',–',60,32,28,dark);
    });
  }
  for (let i=0;i<5;i++) {
    tile('bay'+i,160,80,blue,()=>text(g,'A0'+(i+1),80,42,50));
    tile('desk'+i,100,100,blue,()=>text(g,i+1,50,53,68));
  }
  tile('exit',320,100,'#008358',()=>text(g,'↓   VÝCHOD',160,52,50,white,296));
  tile('panel',320,180,'#e1e9ee',()=>{
    rect(g,blue,0,0,320,34);text(g,'alza.cz     /     Výdej',92,17,16);
    for(let i=0;i<5;i++) {
      rect(g,white,12,42+i*26,290,21);
      rect(g,'#64798c',23,48+i*26,85+i*14,7);
      rect(g,'#98c732',236,46+i*26,47,11);
    }
  });
  tile('window',672,176,blue,()=>alzaLogo(g,672,176,false,white,blue));
  if(corner) {
    for(let i=5;i<15;i++)
      tile('bay'+i,128,64,blue,()=>text(g,(i<10?'B':'C')+'0'+(1+i%5),64,33,40));
    for(const [i,letter] of ['A','B','C'].entries())
      tile('zone'+i,256,64,blue,()=>text(g,letter+'01 – '+letter+'05',128,34,41,white,232));
  }
  return {canvas,tiles};
}
