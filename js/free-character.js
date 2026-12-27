import { el, makePanel } from './panel.js';
import { account, onAccountChange } from './account.js';
import { baseId } from './identity.js';
import { fmtPlayed } from './savegame.js';
import { kc } from './prices.js';
import { regionId } from './regions.js';
import { freeChoice, freeProfiles } from './free-profiles.js';
import { preparePardubice } from './free-preload.js';
import { loading } from './loading/screen.js';
import { creatorOptions, cuts, describeLook, encodeLook, newPlayerLook, styleName, validLook } from './characters/appearance.js';

const button = (label, click, cls = '') => {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = click;
  return b;
};
const first = (list,id) => list.find(a => a.id === id) ?? list[0];

// Draft only. A change to one dimension can invalidate several others.
// Resolve the entire outfit before updating the preview and start button.
function editor(box, initial, changed) {
  const options = creatorOptions();
  let outfit;
  function edit({sex, tone, head, body, style, cut}, zoom) {
    const tones = options.tones(sex);
    if (!tones.includes(tone)) tone = tones[0];
    const styles = options.styles(sex,tone);
    if (!styles.includes(style)) style = styles[0];
    const bodies = options.bodies(sex,tone,style);
    body = first(bodies,body?.id);
    const heads = options.heads(sex,tone);
    head = first(heads,head?.id) ?? body;
    outfit = {sex,tone,head,body,style,cut};
    const set = (key, value) => edit({...outfit,[key]:value}, ['tone','head','cut'].includes(key));
    const focus = document.activeElement?.dataset.field;
    box.replaceChildren();
    function row(name) {
      const field = el('div','fp-field');
      field.append(el('span','',name));
      box.append(field);
      return field;
    }
    const identity = row('Pohlaví');
    for (const id of options.sexes) {
      const b = button(id === 'm' ? 'Muž' : 'Žena', () => set('sex',id));
      b.setAttribute('aria-pressed',String(sex === id));
      b.dataset.field = 'sex'+id;
      identity.append(b);
    }
    const skin = row('Pleť');
    for (const t of tones) {
      const b = button('', () => set('tone',t),'fp-tone');
      const color = options.heads(sex,t)[0]?.skin ?? [0xf3d2b3,0xdba878,0xb07a4f,0x6e4a30][t];
      b.style.setProperty('--tone','#'+(color >>> 0).toString(16).padStart(6,'0').slice(-6));
      b.setAttribute('aria-pressed',String(t === tone));
      b.setAttribute('aria-label','Odstín '+(t+1));
      b.dataset.field = 'tone'+t;
      skin.append(b);
    }
    function cycle(key,name,values,label) {
      const line = row(name);
      const ix = values.indexOf(outfit[key]);
      const move = d => set(key,values[(ix+d+values.length)%values.length]);
      const value = el('strong','',label ?? (ix+1)+' / '+values.length);
      value.setAttribute('aria-live','polite');
      for (const dir of [-1,1]) {
        const b = button(dir < 0 ? '‹' : '›', () => move(dir),'fp-arrow');
        b.disabled = values.length < 2;
        b.dataset.field = key+dir;
        b.setAttribute('aria-label',name + (dir < 0 ? ' zpět' : ' dál'));
        line.append(b);
      }
      line.lastChild.before(value);
    }
    cycle('head','Obličej',heads.length ? heads : [body]);
    cycle('cut','Účes',[undefined,...Object.keys(cuts)],cuts[cut] ?? 'Původní');
    cycle('style','Styl',styles,styleName(style));
    cycle('body','Oblečení',bodies);
    if (focus) box.querySelector('[data-field="'+focus+'"]')?.focus({preventScroll:true});
    changed(encodeLook({head:head.id,body:body.id,cut}),zoom);
  }
  edit(describeLook(initial),false);
}

export function chooseFreeCharacter() {
  return new Promise(resolve => {
    const {profiles,blocked} = freeProfiles();
    const owner = account()?.uid, person = account()?.character;
    const cz = regionId() === 'cz';
    if (!cz && !profiles.some(p => p.resume)) return resolve({redirect:true});
    let selected = profiles[0], code, zoom, render, result, timer, timeout;
    const stopWarm = preparePardubice();
    const abort = new AbortController();
    const panel = makePanel({ title:'Tvoje postava', onClose() {
      finishLoading();
      abort.abort();
      stopWarm(!!result && !result.redirect);
      clearInterval(timer);
      clearTimeout(timeout);
      unsubscribe();
      panel.root.remove();
      resolve(result);
    }});
    const unsubscribe = onAccountChange(() => {
      if (account()?.uid !== owner) panel.close();
    });
    panel.root.classList.add('fp');
    panel.card.setAttribute('aria-label','Tvoje postava');
    panel.sub.textContent = owner ? 'Přihlášený hráč' : 'Host';
    panel.card.addEventListener('keydown', e => {
      if (e.key !== 'Escape') e.stopPropagation();
      if (e.key !== 'Tab') return;
      const all = panel.card.querySelectorAll('button:enabled,input:enabled');
      const first = all[0], last = all[all.length-1];
      if (e.target !== (e.shiftKey ? first : last)) return;
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    });
    const status = el('p','fp-status','Načítám postavy…');
    status.setAttribute('role','status');
    panel.body.append(status);
    panel.open();
    panel.card.querySelector('button').focus();
    function finishLoading() {
      if (!panel.root.classList.contains('fp-loading')) return;
      panel.root.classList.remove('fp-loading');
      loading.hide();
    }
    function error(message, retry) {
      finishLoading();
      clearInterval(timer);
      clearTimeout(timeout);
      status.textContent = message;
      panel.body.replaceChildren(status);
      if (retry) panel.body.append(button('Zkusit znovu',load,'fp-go'));
    }
    async function load() {
      status.textContent = 'Načítám postavy…';
      panel.body.replaceChildren(status);
      panel.root.classList.add('fp-loading');
      loading.begin('Načítám postavy');
      try {
        const { loadPeople, peopleStats, PEOPLE_BASE } = await import('./characters/peopleload.js');
        if (!panel.isOpen) return;
        timer = setInterval(() => {
          const { avatars, total } = peopleStats();
          if (total) loading.step('people', avatars, total);
        }, 120);
        const ready = await Promise.race([loadPeople(PEOPLE_BASE,true),
          new Promise(done => { timeout = setTimeout(() => done(false),180000); })]);
        if (!panel.isOpen) return;
        clearInterval(timer);
        clearTimeout(timeout);
        if (!ready || !creatorOptions().all.length) return error('Postavy se nepodařilo načíst.',true);
        loading.catalogueLoaded();
        finishLoading();
        show();
      } catch (e) {
        if (panel.isOpen) error('Výběr postavy se nepodařilo otevřít. Vrať se do menu a zkus to znovu.');
      }
    }

    function show() {
      const stage = el('div','fp-stage'), canvas = el('canvas');
      const hint = el('small','','Tažením otočíš postavu');
      const view = button('Detail tváře',() => preview(code,!zoom),'fp-view');
      canvas.setAttribute('aria-label','Náhled postavy');
      stage.append(canvas,hint,view);
      function preview(next,closeup) {
        code = next;
        zoom = closeup;
        view.textContent = zoom ? 'Celá postava' : 'Detail tváře';
        render?.(code,zoom);
      }
      function failed() {
        if (!panel.isOpen) return;
        stage.replaceChildren(el('p','fp-status','Náhled WebGPU není dostupný.'));
      }
      import('./characters/free-portrait.js').then(m => m.freePortrait(canvas,abort.signal,failed))
        .then(draw => { render = draw; render?.(code,zoom); }).catch(failed);

      const form = el('div','fp-form'), tabs = el('div','fp-tabs'), details = el('div','fp-details');
      const actions = el('div','fp-actions');
      const contents = el('div','fp-scroll');
      form.append(contents,actions);
      panel.body.replaceChildren(stage,form);
      let draft;
      const spare = profiles.find(p => !p.existing);
      const available = profiles.filter(p => p.existing || p === spare);
      const labels = p => !p.existing ? 'Nová postava' : p.local ? 'Moje postava' : 'Původní postava';
      function choose(p) {
        if (!selected.existing) draft = code;
        selected = p;
        contents.replaceChildren(tabs,details);
        for (const [i,b] of tabs.querySelectorAll('button').entries()) b.setAttribute('aria-pressed',String(available[i] === p));
        const source = p.local || !owner ? 'V tomto prohlížeči' : 'Na účtu';
        details.replaceChildren(el('p','',p.saved ? source : source+' · Pardubice'));
        if (p.saved) {
          const stats = el('dl','fp-stats');
          for (const [label,value] of [['Odehráno',fmtPlayed(p.state.played)],['Herní peníze',kc(p.state.money)]]) {
            const stat = el('div');
            stat.append(el('dt','',label),el('dd','',value));
            stats.append(stat);
          }
          details.append(stats);
        }
        if (blocked) details.append(el('p','','Další uloženou hru nelze načíst. Její data zůstanou zachovaná.'));
        const original = validLook(p.code);
        const fromAccount = validLook(person?.look);
        const relaxedSlot = !p.existing && p.local && profiles.find(other => !other.local && !other.existing);
        const initial = original || fromAccount || newPlayerLook(baseId());
        if (p.existing) {
          if (p.code && !original) details.append(el('p','','Původní model není dostupný. Použije se náhradní vzhled.'));
          preview(initial,false);
        } else {
          const fields = el('div','fp-fields');
          contents.append(fields);
          const change = value => editor(fields,value,preview);
          if (fromAccount) details.append(button('Použít vzhled z účtu', () => change(fromAccount),'fp-link'));
          const legacy = validLook(relaxedSlot?.code);
          if (legacy) details.append(button('Použít původní vzhled', () => change(legacy),'fp-link'));
          change(draft || initial);
        }
        let realistic = true;
        if (!p.local || relaxedSlot) {
          const label = el('label','fp-rules');
          const check = el('input');
          check.type = 'checkbox';
          check.checked = true;
          check.onchange = () => {
            realistic = check.checked;
            if (owner && relaxedSlot) details.firstChild.textContent = (realistic ? source : 'Na účtu') + ' · Pardubice';
          };
          label.append(check,'Realistická pravidla');
          contents.append(label);
        }
        if (cz && p.saved) contents.append(button('Přehrát filmový úvod',() => start('replay'),'fp-link'));
        function start(action) {
          if (!panel.isOpen || account()?.uid !== owner) return;
          const slot = !realistic && relaxedSlot ? relaxedSlot : p;
          result = freeChoice(slot,code,action,realistic);
          if (!result) return error('Uložená hra se změnila. Zavři výběr a otevři ho znovu.');
          panel.close();
        }
        function confirm() {
          actions.replaceChildren(el('p','','Nahradíš postup a inventář vybrané postavy. Vzhled zůstane podle náhledu. Ostatní postavy a kampaň zůstanou beze změny.'),
            button('Potvrdit nový začátek',() => start('restart'),'fp-go'),
            button('Zpět',buttons,'fp-link'));
          actions.lastChild.focus();
        }
        function buttons() {
          const primary = p.resume ? button('Pokračovat, kde jsem skončil',() => start('resume'),'fp-go')
            : button('Začít v Pardubicích',() => start('start'),'fp-go');
          actions.replaceChildren(primary);
          if (p.resume) actions.append(button('Začít znovu v Pardubicích',confirm,'fp-link'));
          if (!cz) {
            const redirect = () => { result = {redirect:true}; panel.close(); };
            actions.lastChild.onclick = redirect;
          }
        }
        buttons();
        contents.scrollTop = 0;
      }
      if (available.length === 1) tabs.append(el('strong','',labels(selected)));
      else for (const p of available) tabs.append(button(labels(p),() => choose(p)));
      choose(selected);
    }
    if (!selected) error('Uložené hry se nepodařilo přečíst. Původní data zůstala zachovaná.');
    else load();
  });
}
