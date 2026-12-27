import { shopSymbol } from './shop-symbol.js';
import { drawBand, drawTile } from './logodraw.js';
import { chainById } from './chains.js';
import { alzaLogo, cornerPrint } from './alza/logo.js';

const sans = '"Avenir Next",Arial,sans-serif';
const roman = 'Georgia,"Times New Roman",serif';
const css = n => '#' + n.toString(16).padStart(6,'0');

// Fit the ink including Czech accents, even with a substituted system font.
function type(g, word, x, y, w, h, font = sans, weight = '700', spacing = 0) {
  g.font = weight+' 100px '+font;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.letterSpacing = spacing+'px';
  const m = g.measureText(word);
  const up = m.actualBoundingBoxAscent ?? 80, down = m.actualBoundingBoxDescent ?? 20;
  const scale = Math.min(h / Math.max(1,up+down),w / Math.max(1,m.width) * 1.15);
  g.save();
  g.translate(x,y);
  g.scale(Math.min(w / Math.max(1,m.width),scale),scale);
  g.fillText(word,0,(up-down)/2);
  g.restore();
}

// Original brush strokes, drawn in a 340 by 210 field.
function fashion(g,x,y,w,h) {
  g.save();
  g.translate(x,y);
  const s = Math.min(w/340,h/210);
  g.scale(s,s);
  g.translate(-170,-105);
  g.fill(new Path2D('M8 192Q26 94 62 25L97 12Q58 89 37 180L19 199Z M80 206Q93 117 141 17L169 4Q120 129 111 195Z M4 113L13 95Q74 76 147 74L132 92Q77 97 4 120Z'));
  g.fill(new Path2D('M173 182L236 25L270 9L254 119Q291 48 314 20L338 8Q307 108 303 196L281 203Q278 165 294 83Q266 123 241 182L227 187L235 82Q202 150 194 193Z'));
  type(g,'&',153,140,68,85,roman,'italic 900');
  g.restore();
}

function brand(g,id,title,W,blade,ink) {
  if (id==='alza') return alzaLogo(g,W,256,blade,ink,'#00539f');
  if (id.startsWith('alza613-')) return cornerPrint(g,id.slice(8));
  const x = W/2;
  g.fillStyle = ink;
  if (chainById(id) && (blade || id!=='norma' && id!=='makro')) {
    g.save();
    g.translate(x,128);
    const s = blade ? 1 : Math.min(1,W/1024);
    g.scale(s,s);
    g.translate(blade ? -128 : -512,-128);
    const ok = blade ? drawTile(g,id) : drawBand(g,id);
    g.restore();
    if (ok) return;
  }
  if (id==='hm') return fashion(g,x,128,W-16,210);
  if (id==='ca') {
    g.strokeStyle = ink; g.lineWidth = 6;
    g.beginPath(); g.ellipse(x,128,blade?114:207,blade?72:102,0,0,Math.PI*2); g.stroke();
    return type(g,'C&A',x,128,blade?180:322,100,roman,'900');
  }
  if (id==='dm') {
    const r = blade ? 96 : 162;
    for (const [offset,c] of [[0,'#ffc500'],[13,'#dc191d']]) {
      g.beginPath(); g.strokeStyle=c; g.lineWidth=17;
      g.moveTo(x-r,187+offset); g.bezierCurveTo(x-r*.35,145+offset,x+r*.35,225+offset,x+r,180+offset); g.stroke();
    }
    return type(g,'dm',x,95,2*r,119, sans,'italic 900');
  }
  if (blade && (id==='max' || id==='benu' || id==='dobrovsky'))
    return shopSymbol(g,id==='dobrovsky' ? 'book' : 'cross',x,128,197,ink);
  if (id==='max' || id==='benu') {
    shopSymbol(g,'cross',x-284,128,150,ink);
    type(g,id==='max' ? 'Dr.Max' : 'BENU',x+68,128,506,139,sans,'900');
    if (id==='max') { g.fillStyle='#ff3b32'; g.fillRect(x+337,47,51,14); g.fillRect(x+356,28,14,51); }
    return;
  }
  if (id==='dobrovsky') {
    g.fillStyle='#ffbe36';
    type(g,'KNIHY',x-346,128,250,86);
    g.fillStyle=ink;
    return type(g,'DOBROVSKÝ',x+137,128,645,108,sans,'900');
  }
  if (id==='bata') return type(g,'Baťa',x,128,W-28,169,roman,'italic 900');
  if (id==='zara') return type(g,'ZARA',x,128,W-28,185,roman,'500',-10);
  if (id==='kik') return type(g,'KiK',x,128,W-28,175,sans,'900');
  if (id==='pepco') return type(g,'pepco',x,119,W-28,152,sans,'900');
  if (id==='zabka') return type(g,title.toLowerCase(),x,125,W-28,149,sans,'900');
  type(g,title.toUpperCase(),x,128,Math.min(W-24,997),139,sans,id==='sinsay'?'500':'900',id==='ny'?3:7);
}

export function paintShop(g,label,ox,oy,w,h) {
  const [blade,style,icon,id,title,paper,foreground] = JSON.parse(label.slice(7));
  const W = blade ? 256 : id ? 1024 : 1440;
  const ink = css(foreground), old = style==='gilt';
  const accent = old ? '#dfb876' : ink;
  g.save();
  g.setTransform(w/W,0,0,h/256,ox,oy);
  g.beginPath(); g.rect(0,0,W,256); g.clip();
  g.fillStyle = css(paper); g.fillRect(0,0,W,256);
  if (id) {
    brand(g,id,title,W,blade,ink);
    g.restore();
    return;
  }
  const relief = g.createLinearGradient(0,0,0,256);
  relief.addColorStop(0,'#0004'); relief.addColorStop(.14,'#ffffff0d');
  relief.addColorStop(.75,'#ffffff00'); relief.addColorStop(1,'#0002');
  g.fillStyle=relief; g.fillRect(0,0,W,256);
  g.fillStyle = g.strokeStyle = accent;
  if (old || style==='rail') {
    g.lineWidth = old ? 5 : 3;
    g.strokeRect(15,15,W-30,226);
    if (old) { g.lineWidth=2; g.strokeRect(26,26,W-52,204); }
  } else if (style==='stripe') {
    g.fillRect(0,235,W,9);
    g.fillRect(0,217,W,5);
  }
  if (blade || !title) {
    shopSymbol(g,icon,W/2,128,185,accent);
    if (!blade) for (const u of [75,861]) {
      g.fillRect(u,122,504,6); g.fillRect(u+58,136,388,3);
    }
  } else {
    const mid = style==='stripe' ? 115 : 128;
    shopSymbol(g,icon,147,mid,181,accent);
    g.fillRect(275,mid-66,4,132);
    g.fillStyle=ink;
    const text = old || style==='plain' ? title.toUpperCase() : title;
    const face = old || icon==='book' ? roman : sans;
    const print = (s,y,h) => type(g,s,840,y,1024,h,face,old?'600':'700',old?5:1);
    if (text.length > 21 && text.includes(' ')) {
      const breaks = [...text.matchAll(/ /g)].map(m=>m.index);
      const k = breaks.reduce((a,b)=>Math.abs(a-text.length/2)<Math.abs(b-text.length/2)?a:b);
      print(text.slice(0,k),mid-42,70); print(text.slice(k+1),mid+42,70);
    } else print(text,mid,old ? 116 : 134);
  }
  g.restore();
}
