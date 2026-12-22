// The Palác branch has red shelf headers, a separate white skin-care bay
// and a backlit capsule over the entrance. Use the shared retail atlas.
export const departments=['PRVNÍ POMOC','BOLEST','KLOUBY A SVALY','CHŘIPKA','KAŠEL','ZAŽÍVÁNÍ','VITAMINY','IMUNITA'];
export const dermo=['VICHY','BIODERMA','AVÈNE','URIAGE'];
export function pharmacyLabels(label){
  for(const name of departments)label(name,name,0xbd1232,0xffffff,false,'bold 19px Arial');
  for(const name of dermo)label(name,name,0xf5fbff,0x243450,false,'bold 21px Arial');
  for(const name of ['Volný prodej','Výdej na recept'])
    label(name,name,0xffffff,0x75192b,false,'bold 21px Arial');
  label('dermo','DERMOCENTRUM',0x45535e,0xffffff);
  label('skin','DERMOKOSMETICKÁ PÉČE O PLEŤ',0x45535e,0xffffff,true,'bold 20px Arial');
  label('rxLine','LÉKÁRNA   •   Dr.Max',0x1c4937,0xf5ffff,false,'bold 17px Arial');
  label('rxMark','Dr.Max',0xffffff,0xd20027,false,'bold 27px Arial');
}

export function fascia(c){
  c.fillStyle='#28282b';c.fillRect(0,0,768,101);
  c.translate(104,0);c.scale(2.1875,101/48);
  c.lineWidth=.25;c.strokeStyle='#696b6d';c.beginPath();
  for(let i=-48;i<307;i+=3.4){
    c.moveTo(i,0);c.lineTo(i+20,48);c.moveTo(i,0);c.lineTo(i-20,48);
  }
  c.stroke();
  c.beginPath();c.roundRect(6,5,120,38,19);
  c.lineWidth=2.1;c.strokeStyle='#ffffff';c.stroke();
  c.textBaseline='middle';c.textAlign='center';c.font='900 30px Arial';
  c.fillStyle='#ff1032';c.fillText('Dr.Max',60,26,86);
  c.fillStyle='#45e92f';
  c.fillRect(104,14,13,4);c.fillRect(108.5,9.5,4,13);
  c.font='bold 27px Arial';c.fillText('Lékárna',190,26,112);
}

export const products=['rxBlue','rxRed','rxGold','rxGreen','rxCare','rxClean'];
const palettes=[
  ['1a579f','5079ac','297d9c','593e76'],['cc2538','295c8a','d37831','a32e46'],
  ['eaa126','e85b22','ffbd38','699245'],['087a78','8faa44','37855d','356984'],
  ['3162a1','5598ad','078ec9','e68865'],['adc9cc','77beba','1c95ac','916d73'],
];
const words=['Aktiv','Extra','C 500','Forte','Hydra','Pure'];
// Three rows per insert, with clustered facings, tickets and shadows.
// A shelf lip in the model sits directly below each row.
export function shelf(c,index){
  const skin=index>=4;
  function rect(x,y,w,h,colour){c.fillStyle=colour;c.fillRect(x,y,w,h);}
  for(let j=0;j<3;j++){
    const y=32+j*32, n=skin?13:10+(index+j)%3, step=252/n;
    rect(0,y-32,256,32,skin?'#9ca8af':'#74777b');
    for(let i=0;i<n;i++){
      const group=Math.floor(i/2)+3*j+index, tone='#'+palettes[index][group%4];
      const width=step-2-(skin?3:0), h=(skin?17:11)+(group*7%10);
      let x=2+i*step+(skin?1.5:0), top=y-h-5;
      rect(x+1.5,top+1,width,h,'#252938');
      rect(x,top,width,h,group%5===1?tone:'#ffffff');
      rect(x,top+h*(group%3===0?.73:.56),width,h*(group%3===0?.22:.33),group%5===1?'#e7e8ea':tone);
      rect(x+width-2,top,2,h,'#242f4138');
      if(skin||index===2)rect(x+2,top-3,width-4,4,tone);
      if(!skin)rect(x+2,top+h*.42,width*.49,1,'#667180');
      c.font='bold 6px Arial';c.fillStyle=group%5===1?'#fff':'#233244';
      c.fillText(words[skin?4+group%2:(group+index)%4],x+1,top+6,width-2);
    }
    rect(0,y-5,256,5,'#f3f5f6');
    for(let x=6;x<245;x+=step*2){
      rect(x,y-5,16,5,(j+x)%4<1?'#ffbf35':'#c5ced5');
      rect(x+3,y-4,9,2,'#30363d');
    }
  }
  rect(0,96,256,5,'#eff2f5');
}
