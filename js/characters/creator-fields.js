import { el } from '../panel.js';
import { creatorLook, creatorOptions, describeLook, encodeLook, styleName } from './appearance.js';
import { CREATOR_CSS } from './creatorstyle.js';
import { bodyEdits, shapeDraft, shapeEditor } from './creator-face.js';
import { FRANK_BODY } from './face-code.js';
import { hasPremium, onPremiumChange, premiumStatus } from '../premium/access.js';
import { creatorPreview } from './creator-preview.js';
import { allowedChoice, availableIdentities, freeIdentities } from '../premium/creator/model.js';

const sexName = s => s === 'm' ? 'Muž' : 'Žena';
const builds = { slim:'Štíhlá', regular:'Střední', broad:'Robustní', full:'Plnější' };
const presetName = a => a.name || a.id.replace(/^hg_/,'').replace(/_/g,' ').replace(/\b[a-z]/g,c => c.toUpperCase());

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
  const men=paid.filter(a=>a.sex==='m');
  const name=a=>a.sex==='m' ? 'Muž '+(men.indexOf(a)+1) : presetName(a);
  let browse;
  let current = describeLook(creatorLook(initial));
  if (!current) throw Error('Postava není k dispozici.');
  const frank = identities.find(a=>a.id===FRANK_BODY && a.sex==='m');
  const draftKey = () => current.preset ?? current.body.id;
  const drafts = new Map();
  const {go,back,cancel,finish,compact} = controls;
  const label = go.textContent;
  let editing, step=0, disposed=false, skip=false, original;
  const draft = () => drafts.get(draftKey());
  const look = () => ({head:current.body.id,body:current.body.id,preset:current.preset,
    face:draft().face.values,...bodyEdits(draft().body,draft().face.age),cut:draft().cut});
  const code = () => encodeLook(look());
  const scroll = box.closest('.fp-scroll,.atc-cr-list');
  const sections = ['Vybrat postavu','Obličej','Výška a váha'];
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
    if (step===1) draft().face.age=base.face.age;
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
      message.textContent=lockedPreview() ? 'Pro výběr ženy potřebuješ Premium.' :
        (free.length===8 ? '8 mužů zdarma.' : 'Načteno '+free.length+' z 8 mužů.')+' Další postavy odemkne Premium.';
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

    function add(a) {
      const title = name(a);
      const active = a === selected && !current.preset && (premium || code()===encodeLook({body:a.id}));
      const locked=!premium && !free.includes(a);
      const b = option('','face'+a.id,active,() => locked ? details(b) : select(a,true),'atc-cr-opt');
      if (locked) {
        b.classList.add('atc-cr-locked');
        b.setAttribute('aria-haspopup','dialog');
      }
      b.setAttribute('aria-label',title+(locked ? ', zamčeno, Premium' : ''));
      b.append(el('span','',a.sex==='m' ? String(men.indexOf(a)+1) : title));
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
  function lockedPreview() {
    return !premium && step===0 && browse==='f' && current.sex!=='f' && paid.find(a=>a.sex==='f');
  }
  function whole() {
    const {sex,body,style} = current;
    const locked=lockedPreview();
    const title = current.preset === 'frank' ? 'Frank' : name(body);
    const row = line('Pohlaví');
    const tab=browse || sex;
    for (const s of ['m','f']) {
      const first=paid.find(a=>a.sex===s);
      if (!first) continue;
      const button=option(sexName(s),'sex'+s,tab===s,()=>{
        if (s===sex || (!premium && s==='f')) {
          browse=s;
          render(false);
        } else select(first,false);
      });
      if (s==='f' && !premium) {
        button.classList.add('atc-cr-women');
        button.setAttribute('aria-description','Vyžaduje Premium');
        button.title='Vyžaduje Premium';
      }
      row.append(button);
    }
    const detail = el('div','atc-cr-detail');
    detail.setAttribute('aria-live','polite');
    const shown=locked || body;
    detail.append(el('strong','',locked ? name(locked) : title),el('span','',
      [(locked ? locked.ageYears : draft().face.age)+' let',builds[shown.build] && builds[shown.build]+' postava',
        styleName(locked ? locked.style : style)+' styl'].filter(Boolean).join(' · ')));
    if (premium && frank && tab==='m') {
      const b=option('Frank','frank',current.preset==='frank',()=>select(frank,true,'frank'),'atc-cr-frank');
      const icon=el('span');
      b.prepend(icon);
      detail.append(b);
      stage.thumb(icon,frank.id,'face','frank');
    }
    box.append(detail);
    gallery(paid.filter(a => a.sex === tab),body);
    if (saved) {
      const keep = option('Uložený vzhled','saved',code()===saved,() => {
        drafts.delete(previous.preset ?? previous.body.id);
        paint(previous,false);
      },'atc-cr-saved');
      box.append(keep);
    }
    const note = el('p','atc-cr-note',premium ? 'V dalších krocích upravíš věk, obličej a postavu.' : '');
    note.setAttribute('role','status');
    box.append(note);
    if (locked) {
      go.textContent='Odemknout s Premium';
      go.setAttribute('aria-haspopup','dialog');
      go.onclick=()=>details(go);
      return;
    }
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
    render(step===1 && !skip);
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
    go.removeAttribute('aria-haspopup');
    go.textContent=step===2 ? label : 'Další';
    back.hidden=!step && !cancel;
    back.onclick=step ? () => trial.proceed(()=>open(skip ? 0 : step-1),false) : cancel;
    controls.onStep?.(step);
    editing=null;
    if (step===0) { original=null; whole(); }
    else if (skip) go.onclick=submit;
    else {
      const body=step===2;
      draft().body.age=draft().face.age;
      editing=shapeEditor(box,body ? draft().body : draft().face,body,(_,input)=>{
        if (!body && draft().face.age<18 && premium) {
          draft().body.values.bust=0;
          draft().body.values.seat=0;
        }
        if (!premium) trial.changed(input);
        changed(code());
      });
      go.onclick=() => trial.proceed(body ? submit : () => open(2),body);
    }
    sync();
    const locked=lockedPreview();
    changed(locked ? encodeLook({body:locked.id}) : code(),zoom);
  }
  function paint(next,zoom) {
    const focus = box.contains(document.activeElement) && document.activeElement.dataset.field;
    browse=null;
    current=next;
    if (!drafts.has(draftKey())) drafts.set(draftKey(),{...shapeDraft(next),cut:next.cut});
    render(zoom);
    if (focus) box.querySelector('[data-field="'+focus+'"]')?.focus({preventScroll:true});
  }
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
    } else if (step===0) {
      const first=browse==='f' && current.sex!=='f' && paid.find(a=>a.sex==='f');
      if (first) select(first,false); else paint(current,false);
    }
    else sync();
  });
  return {
    code,
    get state() { return {...current,...look()}; },
    dispose() {
      disposed=true;
      pricing.abort();
      unsubscribe();
      editing?.dispose?.();
      trial.dispose();
    },
  };
}
