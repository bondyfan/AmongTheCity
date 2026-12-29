import { el } from '../panel.js';
import { creatorLook, creatorOptions, describeLook, encodeLook, styleName } from './appearance.js';
import { CREATOR_CSS } from './creatorstyle.js';
import { shapeDraft, shapeEditor } from './creator-face.js';
import { FRANK_BODY } from './face-code.js';

const sexName = s => s === 'm' ? 'Muž' : 'Žena';
const builds = { slim:'Štíhlá', regular:'Střední', broad:'Robustní', full:'Plnější' };
const name = a => a.name || a.id.replace(/^hg_/,'').replace(/_/g,' ').replace(/\b[a-z]/g,c => c.toUpperCase());
const pick = list => list[Math.floor(Math.random()*list.length)];

function option(label, field, selected, click, cls = '') {
  const b = el('button',cls,label);
  b.type = 'button';
  b.dataset.field = field;
  if (selected != null) b.setAttribute('aria-pressed',String(selected));
  b.onclick = click;
  return b;
}

// The same draft rules apply to free play, campaign, settings and multiplayer.
export function creatorFields(box, initial, stage, changed, controls) {
  if (!document.getElementById('atc-creator-css')) {
    const style = el('style','',CREATOR_CSS);
    style.id = 'atc-creator-css';
    document.head.append(style);
  }
  const { identities } = creatorOptions();
  let current = describeLook(creatorLook(initial));
  if (!current) throw Error('Postava není k dispozici.');
  const frank = identities.find(a=>a.id===FRANK_BODY && a.sex==='m');
  const draftKey = () => current.preset ?? current.body.id;
  const drafts = new Map();
  const {go,back,dice,cancel,finish,compact} = controls;
  const label = go.textContent;
  let editing, step=0;
  const draft = () => drafts.get(draftKey());
  const look = () => ({head:current.body.id,body:current.body.id,preset:current.preset,
    face:draft().face.values,proportions:draft().body.values,cut:draft().cut});
  const code = () => encodeLook(look());
  const scroll = box.closest('.fp-scroll,.atc-cr-list');
  const sections = ['Vybrat postavu','Upravit obličej','Upravit postavu'];

  function group(label,cls) {
    const row = el('div',cls);
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    box.append(row);
    return row;
  }
  function line(label) {
    const row = group(label,compact ? 'fp-field' : 'atc-cr-line');
    row.append(el('span','',label));
    return row;
  }
  function gallery(items,selected) {
    const grid = group('Postavy','atc-cr-faces');
    function add(a) {
      const title = name(a);
      const b = option('','face'+a.id,a === selected && !current.preset,() => select(a,true),'atc-cr-opt');
      b.setAttribute('aria-label',title);
      b.append(el('span','',title));
      grid.append(b);
      stage.thumb(b,a.id,'face');
    }
    if (items.length <= 10) return items.forEach(add);
    // Limit portrait work to the visible choices. Browsing does not replace
    // the selected person or discard edits to their face.
    let page = Math.floor(Math.max(0,items.indexOf(selected))/10);
    const pages = Math.ceil(items.length/10);
    const pager = group('Stránky postav','atc-cr-pager');
    const status = el('span','');
    status.setAttribute('aria-live','polite');
    function turn(step) {
      page = (page + step + pages) % pages;
      grid.replaceChildren();
      items.slice(page*10,page*10+10).forEach(add);
      status.textContent = (page+1)+' / '+pages;
    }
    const prev = option('‹','prevFaces',null,() => turn(-1));
    const next = option('›','nextFaces',null,() => turn(1));
    prev.setAttribute('aria-label','Předchozí postavy');
    next.setAttribute('aria-label','Další postavy');
    pager.append(prev,status,next);
    turn(0);
  }
  function select(a,zoom,variant) {
    paint(describeLook(encodeLook({body:a.id,preset:variant})),zoom);
  }
  function random() {
    if (editing) return editing.random();
    select(pick(identities),false);
  }
  function whole() {
    const {sex,body,style} = current;
    const title = current.preset === 'frank' ? 'Frank' : name(body);
    const row = line('Pohlaví');
    for (const s of ['m','f']) {
      const first = identities.find(a => a.sex === s);
      if (first) row.append(option(sexName(s),'sex'+s,sex === s,() => s === sex ? paint(current,false) : select(first,false)));
    }
    const detail = el('div','atc-cr-detail');
    detail.setAttribute('aria-live','polite');
    detail.append(el('strong','',title),el('span','',
      [body.ageYears && body.ageYears+' let', builds[body.build] && builds[body.build]+' postava',
        styleName(style)+' styl'].filter(Boolean).join(' · ')));
    if (frank && sex==='m') {
      const b=option('Frank','frank',current.preset==='frank',()=>select(frank,true,'frank'),'atc-cr-frank');
      const icon=el('span');
      b.prepend(icon);
      detail.append(b);
      stage.thumb(icon,frank.id,'face','frank');
    }
    box.append(detail);
    gallery(identities.filter(a => a.sex === sex),body);
    const note = el('p','atc-cr-note','V dalších krocích upravíš obličej a tělesné proporce.');
    note.setAttribute('role','status');
    box.append(note);
    go.onclick = async () => {
      go.disabled=true;
      go.textContent='Načítám rysy…';
      const ok = await stage.canShape(body.id).catch(()=>false);
      // A new gallery selection, profile or closed panel invalidates the request.
      if (!note.isConnected) return;
      go.disabled=false;
      if (!ok) {
        go.textContent='Zkusit znovu';
        note.textContent='Úpravy tváře se nenačetly. Výběr postavy zůstává zachovaný.';
        note.scrollIntoView({block:'nearest'});
        return;
      }
      open(1);
    };
  }
  function open(next) {
    step=next;
    render(step!==0);
    scroll.scrollTop=0;
    box.querySelector('.atc-cr-step').focus({preventScroll:true});
  }
  function render(zoom) {
    editing?.dispose?.();
    box.replaceChildren();
    box.dataset.step=step;
    const heading=el('h3','atc-cr-step');
    heading.tabIndex=-1;
    heading.append(el('span','',sections[step]),el('small','', (step+1)+' / 3'));
    box.append(heading);
    go.disabled=false;
    go.textContent=step===2 ? label : 'Další';
    back.hidden=!step && !cancel;
    back.onclick=step ? () => open(step-1) : cancel;
    dice.hidden=step!==0;
    controls.onStep?.(step);
    editing=null;
    if (step===0) whole();
    else {
      const body=step===2;
      editing=shapeEditor(box,body ? draft().body : draft().face,body,()=>changed(code()));
      go.onclick=body ? () => finish(code()) : () => open(2);
    }
    changed(code(),zoom);
  }
  function paint(next,zoom) {
    const focus = box.contains(document.activeElement) && document.activeElement.dataset.field;
    current=next;
    if (!drafts.has(draftKey())) drafts.set(draftKey(),{...shapeDraft(next),cut:next.cut});
    render(zoom);
    if (focus) box.querySelector('[data-field="'+focus+'"]')?.focus({preventScroll:true});
  }
  dice.onclick=random;
  paint(current,false);
  return {
    code,
    get state() { return {...current,...look()}; },
    random,
  };
}
