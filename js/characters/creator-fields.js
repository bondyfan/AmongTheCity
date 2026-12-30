import { el } from '../panel.js';
import { creatorLook, creatorOptions, describeLook, encodeLook, styleName } from './appearance.js';
import { CREATOR_CSS } from './creatorstyle.js';
import { shapeDraft, shapeEditor } from './creator-face.js';
import { FRANK_BODY } from './face-code.js';
import { hasPremium, onPremiumChange, premiumStatus } from '../premium/access.js';
import { offerPremium } from '../premium/offers.js';
import { allowedChoice, freeIdentities } from '../premium/creator/model.js';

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
  let status = premiumStatus();
  let premium = status.active;
  const roster = () => premium ? identities : free;
  let current = describeLook(creatorLook(initial));
  if (!current) throw Error('Postava není k dispozici.');
  const frank = identities.find(a=>a.id===FRANK_BODY && a.sex==='m');
  const draftKey = () => current.preset ?? current.body.id;
  const drafts = new Map();
  const {go,back,dice,cancel,finish,compact} = controls;
  const label = go.textContent;
  let editing, step=0, disposed=false, locked=false, skip=false;
  const draft = () => drafts.get(draftKey());
  const look = () => ({head:current.body.id,body:current.body.id,preset:current.preset,
    face:draft().face.values,proportions:draft().body.values,cut:draft().cut});
  const code = () => encodeLook(look());
  const scroll = box.closest('.fp-scroll,.atc-cr-list');
  const sections = ['Vybrat postavu','Upravit obličej','Upravit postavu'];
  const preview = ['Vybrat postavu','Náhled obličeje','Náhled těla'];
  const sectionName = el('span');
  const message = el('div','atc-cr-access');
  message.id = compact ? 'fp-creator-access' : 'atc-creator-access';
  message.setAttribute('role','status');
  const restore = option('','restore',null,() => {
    const target = fallback();
    if (!target) return open(0);
    const next = describeLook(target);
    drafts.delete(next.preset ?? next.body.id);
    // A different person needs their own morph bank before editing.
    if (current.body.id !== next.body.id) step = 0;
    paint(next,step!==0);
    scroll.scrollTop=0;
    go.focus({preventScroll:true});
  },'atc-cr-restore');
  go.before(restore);
  function fallback() {
    if (previous?.body === current.body) return saved;
    if (free.includes(current.body)) return encodeLook({body:current.body.id});
    return saved || (free.length ? encodeLook({body:free[0].id}) : null);
  }
  function sync() {
    const value = code();
    locked = !allowedChoice(value,saved,premium);
    const target = fallback();
    restore.hidden = !locked || step !== 2;
    restore.textContent = !target ? 'Zpět k výběru' : saved === target ? 'Obnovit vzhled'
      : free.includes(current.body) && !current.preset ? 'Bez úprav' : 'Vybrat zdarma';
    if (step===2) go.textContent = locked ? 'Uložit s Premium' : label;
    if (locked && step===2) go.setAttribute('aria-haspopup','dialog');
    else go.removeAttribute('aria-haspopup');
    box.dataset.premium=String(premium);
    sectionName.textContent = skip ? 'Potvrdit vzhled' : (premium ? sections : preview)[step];
    message.hidden=premium;
    if (premium) return go.removeAttribute('aria-describedby');
    go.setAttribute('aria-describedby',message.id);
    const intro = free.length===8 ? '8 předvoleb zdarma.' : 'Načteno '+free.length+' z 8 předvoleb.';
    const saving = status.checkoutAvailable ? 'Úpravy uložíš s Premium.' : 'Uložení úprav s Premium připravujeme.';
    const text = step===0
      ? intro+' Obličej a tělo si můžeš upravit na zkoušku. '+saving
      : skip ? 'Ponecháš si zvolený vzhled bez dalších úprav.'
      : locked ? 'Náhled · Vlastní úpravy uložíš s Premium.'
      : saved === value ? 'Uložený vzhled ti zůstává. Další úpravy uložíš s Premium.'
      : 'Náhled · Předvolba je zdarma. Úpravy uložíš s Premium.';
    if (text!==message.textContent) message.textContent=text;
  }
  async function submit() {
    if (disposed || !box.isConnected) return;
    const value = code(), explicitOffer = locked;
    if (allowedChoice(value,saved,hasPremium())) return finish(value);
    // Recheck on click, including when a suspended tab wakes past expiry.
    if (!explicitOffer) return sync();
    message.textContent = !status.ready ? 'Premium teď nelze ověřit. Můžeš pokračovat bez úprav.'
      : 'Můžeš se vrátit k původnímu vzhledu nebo si přečíst o Premium.';
    message.scrollIntoView({block:'nearest'});
    if (status.ready) await offerPremium('creator',{source:controls.source,anchor:go});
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
    if (editing) return editing.random();
    if (roster().length) select(pick(roster()),false);
  }
  function whole() {
    const {sex,body,style} = current;
    const title = current.preset === 'frank' ? 'Frank' : name(body);
    const row = line('Pohlaví');
    for (const s of ['m','f']) {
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
    gallery(roster().filter(a => a.sex === sex),body);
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
    back.onclick=step ? () => open(skip ? 0 : step-1) : cancel;
    dice.hidden=step!==0 || !roster().length;
    controls.onStep?.(step);
    editing=null;
    if (step===0) whole();
    else if (skip) go.onclick=submit;
    else {
      const body=step===2;
      editing=shapeEditor(box,body ? draft().body : draft().face,body,()=>{
        sync();
        changed(code());
      });
      go.onclick=body ? submit : () => open(2);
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
    status=next;
    if (next.active===premium) return sync();
    premium=next.active;
    if (step===0) paint(current,false);
    else sync();
  });
  return {
    code,
    get state() { return {...current,...look()}; },
    random,
    dispose() {
      disposed=true;
      unsubscribe();
      editing?.dispose?.();
      restore.remove();
    },
  };
}
