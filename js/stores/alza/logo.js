// A tilted stack of labels and lettering on both the street and the desk.
export function alzaLogo(g,w,h,blade=false,ink='#10141d',paper='#ffffff') {
  g.save();
  g.translate(w/2,h/2);
  const s=Math.min(w/(blade?250:920),h/250);
  g.scale(s,s);
  g.fillStyle=ink;
  g.textAlign='center';
  g.textBaseline='middle';
  g.save();
  g.translate(blade?0:-338,0);
  g.rotate(-.23);
  g.fillRect(-94,-98,183,181);
  g.fillRect(-114,-74,182,177);
  g.rotate(.23);
  g.fillStyle=paper;
  g.font='italic 1000 216px "Arial Black",Arial,sans-serif';
  g.fillText('a',-3,-8,167);
  g.restore();
  if (!blade) {
    g.font='italic 1000 184px "Arial Black",Arial,sans-serif';
    g.fillText('alza.cz',113,11,626);
  }
  g.restore();
}

// Original vector artwork for the wraparound fascia on Palackého třída.
// The side print stretches across two square display windows.
export function cornerPrint(g,id) {
  function text(title,x,y,font,color,max=980) {
    g.font=font+' Arial,sans-serif';
    g.textBaseline='middle';
    g.fillStyle=color;
    g.fillText(title,x,y,max);
  }
  g.textAlign='center';
  if(id==='name') {
    const ink=g.createLinearGradient(0,0,1024,0);
    ink.addColorStop(.57,'#143968');ink.addColorStop(.58,'#202d41');
    text('alza.cz',516,143,'900 210px','#11192d',810);
    text('alza.cz',512,138,'900 210px',ink,810);
  } else if(id==='lime') {
    const grad=g.createLinearGradient(0,0,1024,0);
    grad.addColorStop(0,'#8dcc36');
    grad.addColorStop(.58,'#b5df39');
    grad.addColorStop(1,'#73bc31');
    g.fillStyle=grad;
    g.fillRect(0,0,1024,256);
    for(const x of [242,785]) {
      g.fillStyle='#f8faf9';
      g.beginPath();g.ellipse(x,110,209,276,0,0,2*Math.PI);g.fill();
      g.fillStyle='#343849';
      g.beginPath();g.ellipse(x+36,123,45,57,0,0,2*Math.PI);g.fill();
    }
  } else if(id==='service') {
    g.fillStyle='#959ca4';g.fillRect(0,0,1024,256);
    text('Tisíce položek ihned k odběru',512,76,'700 69px','#192631',954);
    text('Poradíme Vám s výběrem',512,174,'700 69px','#192631',939);
  } else {
    g.scale(2.4,1);
    g.textAlign='left';
    text('Doručení',15,44,'800 31px','#142238');
    text('ZDARMA',15,78,'900 33px','#142238');
    text('na cokoli',15,111,'800 31px','#142238');
    text('s členstvím',16,164,'600 14px','#142238');
    text('alza',15,187,'900 25px','#142238');
    text('plus+',63,187,'italic 900 25px','#f57529');
    const fill=g.createLinearGradient(244,45,415,230);
    fill.addColorStop(0,'#ffb129');fill.addColorStop(1,'#f15412');
    g.fillStyle=fill;
    g.save();g.translate(319,138);g.rotate(-.23);
    g.beginPath();g.roundRect(-81,-72,162,144,31);g.fill();
    g.fillStyle='#ffd158';g.fillRect(-15,-72,30,144);g.fillRect(-81,-12,162,24);
    g.restore();
    g.fillStyle='#e93634';g.beginPath();g.arc(380,46,36,0,2*Math.PI);g.fill();
    text('+',365,48,'900 50px','#fff');
    g.fillStyle='#333e4a';g.fillRect(211,0,6,256);
  }
}
