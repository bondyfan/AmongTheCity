import { el } from '../panel.js';
import { creatorLook, creatorOptions, describeLook, encodeLook, styleName } from './appearance.js';
import { CREATOR_CSS } from './creatorstyle.js';
import { shapeDraft, shapeEditor } from './creator-face.js';
import { FRANK_BODY } from './face-code.js';
import { hasPremium, onPremiumChange, premiumStatus } from '../premium/access.js';
import { creatorPreview } from './creator-preview.js';
import { allowedChoice, availableIdentities, freeIdentities } from '../premium/creator/model.js';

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
  const free = freeIdentities(identities);
  const saved = creatorLook(controls.saved);
  const previous = describeLook(saved);
  let premium = premiumStatus().active;
  const pricing = new AbortController();
  const paid = availableIdentities(true,identities);
  const roster = () => premium ? paid : free;
  let current = describeLook(creatorLook(initial));
  if (!current) throw Error('Postava není k dispozici.');
  const frank = identities.find(a=>a.id===FRANK_BODY && a.sex==='m');
  const draftKey = () => current.preset ?? current.body.id;
  const drafts = new Map();
  const {go,back,dice,cancel,finish,compact} = controls;
  const label = go.textContent;
  let editing, step=0, disposed=false, skip=false, original;
  const draft = () => drafts.get(draftKey());
  const look = () => ({head:current.body.id,body:current.body.id,preset:current.preset,
    face:draft().face.values,proportions:draft().body.values,cut:draft().cut});
  const code = () => encodeLook(look());
  const scroll = box.closest('.fp-scroll,.atc-cr-list');
  const sections = ['Vybrat postavu','Obličej','Proporce'];
  const sectionName = el('span');
  const message = el('div','atc-cr-access');
  message.id = compact ? 'fp-creator-access' : 'atc-creator-access';
  message.setAttribute('role','status');
  const trial = creatorPreview(box,stage,go,back,() => {
    if (disposed || hasPremium() || !editing || !original) return;
    const value = code();
    if (value === original) return;
    const base = shapeDraft(describeLook(original));
    const key = step===1 ? 'face' : 'body';
    draft()[key].values = base[key].values;
    editing.refresh();
    changed(code());
    return value;
  });
  async function details(anchor) {
    try {
      const {openPricing} = await import('../premium/pricing/open.js');
      if (disposed || !anchor.isConnected || hasPremium()) return;
      await openPricing({feature:'creator',source:controls.source,signal:pricing.signal});
    } catch {
      if (!disposed) {
        message.textContent='Ceník se nepodařilo načíst.';
        message.hidden=false;
      }
    }
  }
  function sync() {
    box.dataset.premium=String(premium);
    sectionName.textContent = skip ? 'Potvrdit vzhled' : sections[step];
    message.hidden=premium || step!==0;
    if (message.hidden) {
      message.textContent='';
      go.removeAttribute('aria-describedby');
    } else {
      go.setAttribute('aria-describedby',message.id);
      message.textContent=(free.length===8 ? '8 mužů zdarma.' : 'Načteno '+free.length+' z 8 mužů.')+' S Premium si vybereš i ze 4 žen.';
    }
    if (!premium && step && !skip) {
      const offer = option('Premium','premium',null,() => details(offer),'atc-cr-premium');
      offer.setAttribute('aria-label','O Premium');
      offer.setAttribute('aria-haspopup','dialog');
      sectionName.append(offer);
    }
  }
  function submit() {
    const active = hasPremium();
    if (disposed || !box.isConnected || step!==2) return;
    const value = code();
    if (allowedChoice(value,saved,active)) finish(value);
  }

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
    if (items.length <= 8) grid.classList.add('atc-cr-four');
    function add(a) {
      const title = name(a);
      const active = a === selected && !current.preset && (premium || code()===encodeLook({body:a.id}));
      const b = option('','face'+a.id,active,() => select(a,true),'atc-cr-opt');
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
    // A Free tile always means the unedited person, even if a saved custom
    // appearance or an abandoned preview shares the same underlying rig.
    if (!premium) drafts.delete(a.id);
    paint(describeLook(encodeLook({body:a.id,preset:variant})),zoom);
  }
  function random() {
    if (step!==0) return;
    if (roster().length) select(pick(roster()),false);
  }
  function whole() {
    const {sex,body,style} = current;
    const title = current.preset === 'frank' ? 'Frank' : name(body);
    const row = line('Pohlaví');
    for (const s of ['m','f']) {
      if (!premium && s==='f') {
        const women=option('Žena','sexf',null,()=>details(women),'atc-cr-women');
        women.setAttribute('aria-haspopup','dialog');
        women.append(el('span','','Premium'));
        row.append(women);
        continue;
      }
      const first = roster().find(a => a.sex === s);
      if (first) row.append(option(sexName(s),'sex'+s,sex === s,() => s === sex ? paint(current,false) : select(first,false)));
    }
    const detail = el('div','atc-cr-detail');
    detail.setAttribute('aria-live','polite');
    detail.append(el('strong','',title),el('span','',
      [body.ageYears && body.ageYears+' let', builds[body.build] && builds[body.build]+' postava',
        styleName(style)+' styl'].filter(Boolean).join(' · ')));
    if (premium && frank && sex==='m') {
      const b=option('Frank','frank',current.preset==='frank',()=>select(frank,true,'frank'),'atc-cr-frank');
      const icon=el('span');
      b.prepend(icon);
      detail.append(b);
      stage.thumb(icon,frank.id,'face','frank');
    }
    box.append(detail);
    if (premium || sex==='m') gallery(roster().filter(a => a.sex === sex),body);
    else box.append(el('p','atc-cr-note','Tahle postava ti zůstává i bez Premium.'));
    if (saved) {
      const keep = option('Uložený vzhled','saved',code()===saved,() => {
        drafts.delete(previous.preset ?? previous.body.id);
        paint(previous,false);
      },'atc-cr-saved');
      box.append(keep);
    }
    const note = el('p','atc-cr-note',premium ? 'V dalších krocích upravíš obličej a tělesné proporce.' : '');
    note.setAttribute('role','status');
    box.append(note);
    go.onclick = async () => {
      go.disabled=true;
      go.textContent='Načítám rysy…';
      const ok = await stage.canShape(body.id).catch(()=>false);
      // A new gallery selection, profile or closed panel invalidates the request.
      if (disposed || !note.isConnected) return;
      go.disabled=false;
      if (!ok) {
        go.textContent='Zkusit znovu';
        note.textContent='Úpravy tváře se nenačetly. Výběr postavy zůstává zachovaný.';
        if (allowedChoice(code(),saved,hasPremium()))
          note.append(option('Pokračovat bez úprav','skip',null,()=>open(2,true),'atc-cr-saved'));
        note.scrollIntoView({block:'nearest'});
        return;
      }
      open(1);
    };
  }
  function open(next,withoutEdits=false) {
    if (step===0 && next!==0) original=code();
    skip=withoutEdits;
    step=next;
    render(step!==0 && !skip);
    scroll.scrollTop=0;
    box.querySelector('.atc-cr-step').focus({preventScroll:true});
  }
  function render(zoom) {
    editing?.dispose?.();
    box.replaceChildren();
    box.dataset.step=step;
    const heading=el('h3','atc-cr-step');
    heading.tabIndex=-1;
    heading.append(sectionName,el('small','', (step+1)+' / 3'));
    box.append(heading,message);
    go.disabled=false;
    go.textContent=step===2 ? label : 'Další';
    back.hidden=!step && !cancel;
    back.onclick=step ? () => trial.proceed(()=>open(skip ? 0 : step-1),false) : cancel;
    dice.hidden=step!==0 || !roster().length;
    controls.onStep?.(step);
    editing=null;
    if (step===0) { original=null; whole(); }
    else if (skip) go.onclick=submit;
    else {
      const body=step===2;
      editing=shapeEditor(box,body ? draft().body : draft().face,body,(_,input)=>{
        if (!premium) trial.changed(input);
        changed(code());
      });
      go.onclick=() => trial.proceed(body ? submit : () => open(2),body);
    }
    sync();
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
  const unsubscribe = onPremiumChange(next => {
    if (disposed) return;
    if (next.active===premium) return;
    premium=next.active;
    trial.clear();
    if (!premium) {
      // A paid draft may include a different identity. Never interpret it as
      // the original just because the user is already on the last page.
      const target = [original,code(),saved].find(c => allowedChoice(c,saved,false))
        || (free.length && encodeLook({body:free[0].id}));
      if (!target) { cancel?.(); return; }
      drafts.clear();
      original=target;
      step=0;
      skip=false;
      paint(describeLook(target),false);
      scroll.scrollTop=0;
    } else if (step===0) paint(current,false);
    else sync();
  });
  return {
    code,
    get state() { return {...current,...look()}; },
    random,
    dispose() {
      disposed=true;
      pricing.abort();
      unsubscribe();
      editing?.dispose?.();
      trial.dispose();
    },
  };
}
