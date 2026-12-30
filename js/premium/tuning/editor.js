import { makePanel, el } from '../../panel.js';
import { carLabel } from '../../vehicles.js';
import { ROADSTER_WHITE } from '../../carlook.js';
import * as access from '../access.js';
import { offerPremium } from '../offers.js';
import { editCar, invalidPlate, normalizeAppearance, plateText, readAppearance, rims, wraps, seats, tints, sounds } from './model.js';
import { audition } from './audition.js';
import { preview } from './preview.js';
import './style.css';

const paints = {
  '#f3f5ef':'Perleťová', '#909da9':'Titan', '#20242d':'Grafit', '#151619':'Černá',
  '#b51735':'Rubín', '#ff562c':'Mandarinka', '#f7be30':'Zlatá', '#138367':'Smaragd',
  '#38baba':'Laguna', '#1952bd':'Kobalt', '#7145b4':'Ametyst', '#ef92b1':'Růžová',
};

function button(label, click, cls = '') {
  const node = el('button',cls,label);
  node.type = 'button';
  node.onclick = click;
  return node;
}

function select(title, values) {
  const node = el('select');
  node.setAttribute('aria-label',title);
  for (const [key,label] of Object.entries(values)) node.add(new Option(label,key));
  return node;
}

function field(title, control) {
  const label = el('label','tn-field');
  label.append(el('span','',title),control);
  return label;
}

function trap(event) {
  event.stopPropagation();
  if (event.key!=='Tab') return;
  const focusable = event.currentTarget.querySelectorAll('button:enabled,input:enabled,select:enabled,[tabindex="0"]');
  const end = event.shiftKey ? focusable[0] : focusable[focusable.length-1];
  if (event.target!==end) return;
  event.preventDefault();
  (event.shiftKey ? focusable[focusable.length-1] : focusable[0]).focus();
}

export function openEditor(ctx, fleet, firstId, usable, anchor, closed) {
  const controller = new AbortController(), {signal} = controller;
  let gpu, audio, unsubscribe, current;
  const drafts = new Map();
  const panel = makePanel({ title:'Tuning', onClose(){
    controller.abort();
    unsubscribe?.();
    audio?.stop();
    panel.root.remove();
    if (anchor?.isConnected) anchor.focus({preventScroll:true});
    closed();
  }});
  panel.root.classList.add('atc-tuning');
  panel.card.lang = 'cs';
  panel.card.setAttribute('aria-label','Tuning auta');
  panel.card.onkeydown=trap;
  const cars = fleet.listCars().filter(c=>!c.archived);
  if (!cars.length || !cars.some(c=>c.id===firstId)) {
    panel.body.append(el('p','atc-pn-note',cars.length ? 'Vyber vůz mimo archiv v aplikaci Moje auta.' :
      'Nejdřív si pořiď auto v autosalonu nebo u zaparkovaného vozu klávesou B.'));
    panel.open();
    panel.card.querySelector('button').focus();
    return panel;
  }

  function carName(car) {
    const same = cars.some(other=>other.kind===car.kind && other.id!==car.id);
    const tag = readAppearance(ctx.profileKey(),car).plate || (same ? car.id.slice(-4).toUpperCase() : '');
    return (tag ? tag+' · ' : '') + carLabel(car.kind);
  }
  const picker = select('Upravované auto',Object.fromEntries(cars.map(car=>[car.id,carName(car)+(car.active?' · aktivní':'')])));
  picker.value = firstId;
  panel.sub.append(picker);
  const stage = el('div','tn-stage');
  const canvas = el('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','3D náhled auta. Otáčej tahem nebo šipkami.');
  const loading = el('span','tn-loading','Připravuji náhled…');
  const controls = el('div','tn-views');
  const views = {body:'Celek',side:'Bok',rear:'Záď',plate:'SPZ',seat:'Sedadla'};
  const angles = new Map();
  for (const [id,label] of Object.entries(views)) {
    const control = button(label,()=>gpu?.setView(id));
    angles.set(id,control);
    controls.append(control);
  }
  function viewChanged(view) {
    for (const [key,control] of angles) control.setAttribute('aria-pressed',String(key===view));
  }
  stage.append(canvas,loading,controls);

  const form = el('div','tn-config');
  const plate = el('input');
  plate.autocomplete = 'off';
  plate.autocapitalize = 'characters';
  plate.spellcheck = false;
  plate.placeholder = 'ATC 12345';
  plate.maxLength = 16;
  const plateBox = el('div','tn-plate');
  const plateHint = el('small','tn-help');
  plateHint.id = 'tn-plate-help';
  plate.setAttribute('aria-describedby',plateHint.id);
  const clear = button('Původní',()=>{ plate.value=''; plate.oninput(); });
  clear.setAttribute('aria-label','Původní SPZ');
  plateBox.append(field('SPZ na přání',plate),clear);
  const paint = el('input');
  paint.type = 'color';
  paint.title = 'Vlastní odstín';
  paint.setAttribute('aria-label',paint.title);
  const palette = el('div','tn-palette');
  const swatches = [];
  for (const [value,name] of Object.entries(paints)) {
    const swatch = button('',()=>change('paint',value,'body'),'tn-swatch');
    swatch.style.setProperty('--coat',value);
    swatch.title = name;
    swatch.setAttribute('aria-label',name);
    palette.append(swatch);
    swatches.push({swatch,value});
  }
  const paintTitle = el('div','tn-paint');
  const resetPaint = button('Původní',()=>change('paint','','body'));
  resetPaint.setAttribute('aria-label','Původní lak');
  paintTitle.append(el('span','','Lak'),paint,resetPaint);
  const settings = el('div','tn-grid');
  const inputs = {};
  for (const [key,title,list,view] of [
    ['rims','Disky',rims,'side'],['wrap','Polep',wraps],['tint','Ztmavení skel',tints,'side'],
    ['seat','Čalounění',seats,'seat'],['sound','Zvuk motoru',sounds],
  ]) {
    const input = inputs[key] = select(title,list);
    input.onchange = () => change(key,input.value,view ?? (key==='wrap' ?
      (input.value==='rally'||input.value==='flash'?'side':'body') : null));
    settings.append(field(title,input));
  }
  settings.append(button('Přehrát ukázku',()=>message(audio.play(current.draft.sound))));
  form.append(plateBox,plateHint,paintTitle,palette,settings);

  const footer = el('div','tn-footer');
  const note = el('span');
  note.setAttribute('role','status');
  const save = button('',submit,'tn-save');
  const reset = button('Vrátit změny',()=>{
    current.draft = {...current.session.appearance};
    render('body');
  });
  footer.append(note,reset,save);
  panel.body.append(stage,form,footer);

  function message(text) {
    note.textContent = text || (access.hasPremium() ? 'Výkon auta ani policejní záznam se nemění.' :
      'Náhled je zdarma. Uložené úpravy ti zůstanou i po skončení Premium.');
  }

  function render(view) {
    if (!current) return;
    const {session,draft} = current;
    const invalid = plateText(draft.plate)===null;
    const {active,ready} = access.premiumStatus();
    if (plate.value!==draft.plate) plate.value=draft.plate;
    plate.setAttribute('aria-invalid',String(invalid));
    plateHint.textContent = invalid ? invalidPlate : '8 znaků, alespoň 1 číslice. Prázdné pole vrátí původní SPZ.';
    plateHint.classList.toggle('tn-invalid',invalid);
    for (const [key,input] of Object.entries(inputs)) input.value=draft[key];
    const stockColor = session.car.kind==='roadster' ? ROADSTER_WHITE : session.car.color;
    paint.value = draft.paint || '#'+stockColor.toString(16).padStart(6,'0');
    for (const {swatch,value} of swatches) swatch.setAttribute('aria-pressed',String(value===draft.paint));
    gpu?.set(session.car,normalizeAppearance(draft));
    if (view) gpu?.setView(view);
    save.textContent = !ready ? 'Ověřuji členství' : active ? 'Uložit na auto' : 'Uložit s Premium';
    save.disabled = !gpu || invalid || !ready;
    message(!ready ? 'Členství zatím nelze ověřit. Náhled je dostupný.' : '');
  }

  function change(key,value,view) {
    current.draft[key] = value;
    render(view);
  }
  plate.oninput = () => change('plate',plate.value,'plate');
  paint.oninput = () => change('paint',paint.value,'body');

  function choose() {
    const id = picker.value;
    if (!usable() || signal.aborted || !ctx.profileKey()) {
      panel.close();
      return;
    }
    if (!drafts.has(id)) {
      const session = editCar(ctx,fleet,access,id);
      if (session.error) {
        if (current) { picker.value=current.session.car.id; message(session.error); }
        else { panel.close(); ctx.hint(session.error); }
        return;
      }
      drafts.set(id,{session,draft:{...session.appearance}});
    }
    current = drafts.get(id);
    audio?.stop();
    audio = audition(current.session.car.kind);
    render('body');
  }

  function submit() {
    if (!gpu || signal.aborted || save.disabled) return;
    if (!usable()) return message(ctx.profileKey() ? 'Vrať se k pracovnímu stolu.' : 'Vrať se ke svému profilu.');
    const {session,draft} = current;
    const result = session.save(draft);
    if (result.error) return message(result.error);
    if (result.locked) {
      const source = draft.plate!==session.appearance.plate ? 'plate' : draft.paint!==session.appearance.paint ? 'paint' : 'editor';
      void offerPremium('tuning',{source,anchor:save});
      return;
    }
    window.dispatchEvent(new CustomEvent('atc:tuning-change',{detail:result}));
    const saved = 'Úpravy uloženy na '+carName(session.car)+'.';
    const other = [...drafts.values()].find(d=>d!==current &&
      Object.keys(d.draft).some(k=>d.draft[k]!==d.session.appearance[k]));
    if (other) {
      session.appearance = result.appearance;
      current.draft = {...result.appearance};
      picker.selectedOptions[0].text = carName(session.car)+(session.car.active?' · aktivní':'');
      render();
      message(saved+' Rozpracované úpravy má ještě '+carName(other.session.car)+'.');
    } else {
      panel.close();
      ctx.hint(saved);
    }
  }

  function failed(error) {
    if (signal.aborted) return;
    console.warn('Náhled tuningu',error);
    gpu=null;
    save.disabled=true;
    loading.hidden=false;
    loading.textContent='Náhled WebGPU není dostupný. Zkus tuning znovu.';
  }

  panel.open();
  picker.onchange = choose;
  choose();
  if (!panel.isOpen) return null;
  picker.focus({preventScroll:true});
  unsubscribe = access.onPremiumChange(()=>render());
  preview(canvas,signal,failed,viewChanged).then(api=>{
    if (!api || signal.aborted) return;
    gpu=api;
    loading.hidden=true;
    render();
  }).catch(failed);
  return panel;
}
