// Fixed swatches only. No user-supplied values go into CSS or an SVG.
export const paints = [
  { id:'stock', name:'Tovární', light:'#ffd989', mid:'#818985', dark:'#313a3e' },
  { id:'bay', name:'Laguna', light:'#9affec', mid:'#19b9ac', dark:'#0c374a' },
  { id:'copper', name:'Měď', light:'#ffe5b6', mid:'#f68d48', dark:'#592331' },
  { id:'violet', name:'Soumrak', light:'#eccfff', mid:'#ac82ff', dark:'#33235b' },
  { id:'cherry', name:'Višeň', light:'#ffced5', mid:'#eb5072', dark:'#5a1631' },
];
export const patterns = [
  { id:'silk', name:'Satén', layer:'linear-gradient(112deg, #fff2, transparent 22%)' },
  { id:'race', name:'Pruhy', layer:'repeating-linear-gradient(124deg, #fff1 0 6px, #03091929 6px 12px)' },
  { id:'mesh', name:'Mřížka', layer:'repeating-linear-gradient(45deg, #fff2 0 1px, transparent 1px 6px), repeating-linear-gradient(-45deg, #fff2 0 1px, transparent 1px 6px)' },
];

export function finish(id) {
  if (id === 'stock') return { id, paint:paints[0], name:paints[0].name };
  if (typeof id !== 'string') return;
  const [colour, texture] = id.split('.');
  const paint = paints.find(p => p.id === colour && colour !== 'stock');
  const pattern = patterns.find(p => p.id === texture);
  if (!paint || !pattern || id !== colour + '.' + texture) return;
  return { id, paint, pattern, name:paint.name + ' · ' + pattern.name };
}

export function enamel({ paint, pattern }) {
  const coat = 'linear-gradient(113deg,' + paint.dark + ',#0c1822 68%,' + paint.dark + ')';
  return pattern ? pattern.layer + ',' + coat : coat;
}

export function decorate(card, design) {
  if (!card || !design?.pattern) return;
  const { light, mid, dark } = design.paint;
  card.style.borderColor = mid;
  const head = card.querySelector('.atc-pn-head');
  head.style.background = enamel(design);
  head.style.boxShadow = 'inset 0 -2px ' + mid;
  head.title = design.name;
  // Only decorative surfaces. Leave every puzzle cue, target and control alone.
  const metal = [dark, light, mid, dark, mid];
  for (const id of ['alk-grip','alk-gold','alk-rim']) {
    card.querySelectorAll('#' + id + ' stop').forEach((stop,i) => stop.setAttribute('stop-color',metal[i]));
  }
  const bezel = card.querySelector('.ats-face, .ats-field');
  if (bezel) bezel.style.outline = '1px solid ' + mid;
}
