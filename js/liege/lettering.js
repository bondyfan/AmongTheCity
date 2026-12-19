// Special artwork uses the existing wordmark slots and lifetime. Keep the
// panel's physical aspect here, since each slot is stretched onto its quad.
const shapes = { oval:[600,190], blade:[300,650], menu:[640,280], poster:[300,400],
  cafe:[300,405],pain:[300,405],vitrine:[300,405],
  roture:[480,160], blanchisserie:[700,184], tchantches:[120,760], simenon:[580,96] };

export function paintOutremeuse(g,label,ox,oy,w,h) {
  const name=label.slice(4), size=shapes[name];
  if (!size) return false;
  const [W,H]=size;
  g.save();
  if(name==='tchantches'||name==='blade') g.setTransform(0,h/W,-w/H,0,ox+w,oy);
  else g.setTransform(w/W,0,0,h/H,ox,oy);
  const gold='#ffe597', ivory='#fff3d4', purple='#302074';
  const text=(s,y,px,col=ivory,font='bold',x=W/2,max=W*.92)=>{
    g.font=font+' '+px+'px Arial, sans-serif';
    g.textAlign='center'; g.textBaseline='middle'; g.fillStyle=col;
    g.fillText(s,x,y,max);
  };
  const border=(color,line=4)=>{
    g.strokeStyle=color; g.lineWidth=line;g.strokeRect(6,6,W-12,H-12);
  };
  let bg=purple;
  if(name==='roture') bg='#173550';
  if(name==='tchantches') bg='#665f57';
  if(name==='simenon'||name==='menu'||name==='poster') bg='#272321';
  if(name==='blanchisserie') bg='#b1332b';
  if(name==='pain') bg='#7b381d';
  if(name==='cafe') bg='#17342f';
  if(name==='vitrine') bg='#99312d';
  g.fillStyle=bg;g.fillRect(0,0,W,H);
  if(name==='oval'||name==='blade'){
    const y=name==='blade'?128:95;
    g.strokeStyle=gold;g.lineWidth=7;g.beginPath();g.ellipse(W/2,y,W*.46,W*.14,-.095,0,Math.PI*2);g.stroke();
    g.translate(W/2,y);g.rotate(-.095);text('VITEZ',3,W*.18,gold,'italic 900',0,W*.78);g.rotate(.095);g.translate(-W/2,-y);
    if(name==='blade') {
      text('RESTO',300,76,gold);text('SNACK',379,76,gold);
      text('SPÉCIALITÉS',525,36,gold);text('BALKANIQUES',569,36,gold);
    }
  } else if(name==='pain'||name==='cafe'){
    border(gold);
    text(name==='pain'?'ARTISAN':'CAFÉ',70,54,ivory,'italic bold');
    g.fillStyle=gold;
    g.strokeStyle=gold;
    g.lineWidth=8;
    if(name==='pain'){
      g.beginPath();g.ellipse(150,198,103,63,-.26,0,Math.PI*2);g.fill();
      g.strokeStyle=bg;
      for(let x=85;x<192;x+=48){
        const y=159-(x-85)*.26;
        g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+31,y+10,x+37,y+55);g.stroke();
      }
    }else{
      g.beginPath();g.arc(210,205,29,0,Math.PI*2);g.stroke();
      g.beginPath();g.arc(145,177,73,0,Math.PI);g.fill();
      g.fillRect(54,256,192,8);
      for(const x of [121,166]){
        g.beginPath();g.moveTo(x,155);g.bezierCurveTo(x+34,137,x-26,129,x+10,107);g.stroke();
      }
    }
    text(name==='pain'?'PAIN FRAIS':'PLAT DU JOUR',335,36);
  } else if(name==='vitrine'){
    border(ivory);
    text('OFFRES',90,45);
    text('DU',147,40);
    text('MOMENT',218,58,ivory,'italic bold');
    g.fillStyle=gold;g.fillRect(42,276,216,5);
    text('ENTREZ',337,33);
  } else if(name==='blanchisserie'){
    border(ivory);text('NETTOYAGE À SEC  •  BLANCHISSERIE',39,38);
    text("CLEAN’IN",119,92,ivory,'italic');
  } else if(name==='roture'){
    border(ivory);text('RUE',42,38);text('ROTURE',103,80);
  } else if(name==='tchantches'){
    [...'TCHANTCHÈS'].forEach((a,i)=>text(a,45+75*i,86,gold,'900'));
  } else if(name==='simenon'){
    text('GEORGES  SIMENON',52,48,gold);
  } else {
    border(gold);
    text('VITEZ',H*.18,64,gold,'italic 900');
    ['ĆEVAPČIĆI','PLJESKAVICA','GRILLADES  •  AJVAR'].forEach((s,i)=>text(s,H*(.43+.195*i),38));
  }
  g.restore();
  return true;
}
