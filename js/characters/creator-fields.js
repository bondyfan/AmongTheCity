import { el } from '../panel.js';
import { creatorOptions, cuts, describeLook, encodeLook, styleName } from './appearance.js';
import { CREATOR_CSS } from './creatorstyle.js';
import { faceDraft, faceEditor } from './creator-face.js';
import { FRANK_BODY } from './face-code.js';

const sexName = s => s === 'm' ? 'Muž' : 'Žena';
const skin = [0xf3d2b3,0xdba878,0xb07a4f,0x6e4a30];
const builds = { slim:'Štíhlá', regular:'Střední', broad:'Robustní', full:'Plnější' };
const name = a => a.name || a.id.replace(/^hg_/,'').replace(/_/g,' ').replace(/\b[a-z]/g,c => c.toUpperCase());
const pick = list => list[Math.floor(Math.random()*list.length)];
const keep = (list,current) => list.includes(current) ? current : list[0];

function option(label, field, selected, click, cls = '') {
  const b = el('button',cls,label);
  b.type = 'button';
  b.dataset.field = field;
  if (selected != null) b.setAttribute('aria-pressed',String(selected));
  b.onclick = click;
  return b;
}

// The same draft rules apply to free play, campaign, settings and multiplayer.
// Switching collections leaves the other collection's last choice intact.
export function creatorFields(box, initial, stage, changed, compact = false) {
  if (!document.getElementById('atc-creator-css')) {
    const style = el('style','',CREATOR_CSS);
    style.id = 'atc-creator-css';
    document.head.append(style);
  }
  const options = creatorOptions();
  const { identities, legacy } = options;
  let current = describeLook(initial);
  const frank = identities.find(a=>a.id===FRANK_BODY && a.sex==='m');
  const draftKey = () => current.preset ?? current.body.id;
  const drafts = new Map();
  let classic, preset, editing;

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
  function gallery(label,items,selected,mode,choose) {
    const hg = selected.hg;
    if (!hg) box.append(el('div','atc-cr-label',label));
    const grid = group(label,hg ? 'atc-cr-faces' : 'atc-cr-grid');
    function add(a,i) {
      const title = hg ? name(a) : label + ' ' + (i+1);
      const b = option('',mode+a.id,a === selected && !current.preset,() => choose(a),'atc-cr-opt');
      b.setAttribute('aria-label',title);
      b.append(el('span','',hg ? title : i+1));
      grid.append(b);
      stage.thumb(b,a.id,mode);
    }
    if (!hg || items.length <= 10) return items.forEach(add);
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
    paint(describeLook(encodeLook({body:a.id,preset:variant,face:drafts.get(variant ?? a.id)?.values})),zoom);
  }
  function collection() {
    if (!identities.length || !legacy.length) return;
    const tabs = group('Sada postav','atc-cr-tabs');
    for (const [hg,label] of [[true,'Hotové postavy'],[false,'Původní modely']]) {
      tabs.append(option(label,'models'+hg,!!current.body.hg === hg,() => {
        const previous = hg ? preset : classic;
        if (previous) return paint(previous,false);
        const items = hg ? identities : legacy;
        select(items.find(a => a.sex === current.sex) ?? items[0],false);
      }));
    }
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
    gallery('Hotové postavy',identities.filter(a => a.sex === sex),body,'face',a => select(a,true));
    const note = el('p','atc-cr-note','Účes, tělo a oblečení patří k vybrané postavě.');
    const edit = option('Upravit obličej','sculpt',null,async () => {
      edit.disabled=true;
      edit.textContent='Načítám rysy…';
      const ok = await stage.canShape(body.id);
      if (!edit.isConnected) return;
      if (!ok) {
        edit.disabled=false;
        edit.textContent='Zkusit znovu';
        note.textContent='Úpravy tváře se nenačetly. Výběr postavy zůstává zachovaný.';
        return;
      }
      const draft = drafts.get(draftKey());
      changed(code(),true);
      editing = faceEditor(box,draft,title,values => {
        current.face=values;
        changed(code(),true);
      },() => {
        paint(current,true);
        box.querySelector('[data-field=sculpt]')?.focus();
      });
    },'atc-face-edit');
    box.append(edit,note);
  }
  function parts() {
    let {sex,tone,head,body,style,cut} = current;
    const tones = options.tones(sex);
    tone = keep(tones,tone);
    const styles = options.styles(sex,tone);
    style = keep(styles,style);
    const bodies = options.bodies(sex,tone,style);
    body = keep(bodies,body);
    const heads = options.heads(sex,tone,body);
    head = keep(heads,head) ?? body;
    current = {sex,tone,head,body,style,cut};
    const set = (key,value) => paint({...current,[key]:value}, ['tone','head','cut'].includes(key));

    const gender = line('Pohlaví');
    for (const s of options.sexes) gender.append(option(sexName(s),'sex'+s,sex === s,() => set('sex',s)));
    const complexion = line('Pleť');
    for (const t of tones) {
      const b = option('','tone'+t,t === tone,() => set('tone',t),compact ? 'fp-tone' : 'atc-cr-tone');
      const color = options.heads(sex,t)[0]?.skin ?? skin[t];
      b.style.setProperty('--tone','#'+(color >>> 0).toString(16).padStart(6,'0').slice(-6));
      b.setAttribute('aria-label','Odstín '+(t+1));
      complexion.append(b);
    }
    function cycle(key,label,values,title) {
      const row = line(label);
      const ix = values.indexOf(current[key]);
      const value = el('strong','',title ?? (ix+1)+' / '+values.length);
      value.setAttribute('aria-live','polite');
      for (const dir of [-1,1]) {
        const move = () => set(key,values[(ix+dir+values.length)%values.length]);
        const b = option(dir < 0 ? '‹' : '›',key+dir,null,move,compact ? 'fp-arrow' : 'atc-cr-arrow');
        b.disabled = values.length < 2;
        b.setAttribute('aria-label',label + (dir < 0 ? ' zpět' : ' dál'));
        row.append(b);
      }
      row.lastChild.before(value);
    }
    if (compact) cycle('head','Obličej',heads.length ? heads : [body]);
    else gallery('Obličej',heads,head,'face',a => set('head',a));
    cycle('cut','Účes',[undefined,...Object.keys(cuts)],cuts[cut] ?? 'Původní');
    cycle('style','Styl',styles,styleName(style));
    if (compact) cycle('body','Oblečení',bodies);
    else gallery('Oblečení',bodies,body,'body',a => set('body',a));
  }
  const look = () => ({head:current.head.id,body:current.body.id,cut:current.cut,face:current.face,preset:current.preset});
  const code = () => encodeLook(look());
  function paint(next,zoom) {
    const focus = box.contains(document.activeElement) && document.activeElement.dataset.field;
    current = next;
    editing = null;
    box.replaceChildren();
    collection();
    if (current.body.hg) {
      if (!drafts.has(draftKey())) drafts.set(draftKey(),faceDraft(current.face));
      whole();
      preset = current;
    }
    else { parts(); classic = current; }
    if (focus) box.querySelector('[data-field="'+focus+'"]')?.focus({preventScroll:true});
    changed(code(),zoom);
  }
  paint(current,false);
  return {
    code,
    get state() { return {...current,...look()}; },
    random() {
      if (editing) return editing.random();
      if (current.body.hg) return select(pick(identities),false);
      const body = pick(legacy);
      const head = pick(options.heads(body.sex,body.tone ?? 0,body)) ?? body;
      paint(describeLook(encodeLook({body:body.id,head:head.id})),false);
    },
  };
}
