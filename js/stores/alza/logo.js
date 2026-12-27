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
