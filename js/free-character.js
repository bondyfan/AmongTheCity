import { allowedChoice, starterLook } from './premium/creator/model.js';
import { hasPremium } from './premium/access.js';
import { nativeDisplay } from './render-host.js';
import { el, makePanel } from './panel.js';
import { account, onAccountChange } from './account.js';
import { baseId } from './identity.js';
import { fmtPlayed } from './savegame.js';
import { kc } from './prices.js';
import { regionId } from './regions.js';
import { freeChoice, freeProfiles } from './free-profiles.js';
import { preparePardubice } from './free-preload.js';
import { loading } from './loading/screen.js';
import { creatorLook, defaultLook, missingModel, newPlayerLook, validLook } from './characters/appearance.js';

const button = (label, click, cls = '') => {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = click;
  return b;
};

export function chooseFreeCharacter() {
  return new Promise(resolve => {
    const {profiles,blocked} = freeProfiles();
    const owner = account()?.uid, person = account()?.character;
    const cz = regionId() === 'cz';
    if (!cz && !profiles.some(p => p.resume)) return resolve({redirect:true});
    let selected = profiles[0], code, zoom, portrait, editor, result, timer, timeout;
    const stopWarm = preparePardubice();
    const panel = makePanel({ title:'Tvoje postava', onClose() {
      finishLoading();
      editor?.dispose();
      portrait?.dispose();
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
      const all = [...panel.card.querySelectorAll('button:enabled,input:enabled')].filter(el=>!el.closest('[hidden]'));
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
        if (!ready || !defaultLook(baseId())) return error('Postavy se nepodařilo načíst.',true);
        const { makeStage } = await import('./characters/creatorstage.js');
        const { creatorFields } = await import('./characters/creator-fields.js');
        if (!panel.isOpen) return;
        loading.catalogueLoaded();
        finishLoading();
        show(makeStage,creatorFields,() => loadPeople(PEOPLE_BASE,true));
      } catch (e) {
        if (panel.isOpen) error('Výběr postavy se nepodařilo otevřít. Vrať se do menu a zkus to znovu.');
      }
    }

    function show(makeStage,creatorFields,retryPeople) {
      const stage = el('div','fp-stage'), canvas = el('canvas');
      const hint = el('small','','Tažením otočíš postavu');
      const view = button('Detail tváře',() => preview(code,!zoom),'fp-view');
      canvas.setAttribute('aria-label','Náhled postavy');
      stage.append(canvas,hint,view);
      let detail='face';
      function preview(next,closeup=zoom) {
        code = next;
        zoom = closeup;
        view.textContent = zoom ? 'Celá postava' : detail==='torso' ? 'Detail těla' : 'Detail tváře';
        portrait.setLook(code);
        portrait.focus(zoom ? detail : 'body');
      }
      portrait = makeStage(canvas);

      const form = el('div','fp-form'), tabs = el('div','fp-tabs'), details = el('div','fp-details');
      const actions = el('div','fp-actions');
      const contents = el('div','fp-scroll');
      const noRoster = el('p','fp-status','Nové postavy se nepodařilo načíst.');
      noRoster.setAttribute('role','status');
      form.append(contents,actions);
      panel.body.replaceChildren(stage,form);
      let draft;
      const spare = profiles.find(p => !p.existing);
      const available = profiles.filter(p => p.existing || p === spare);
      const labels = p => !p.existing ? 'Nová postava' : p.local ? 'Moje postava' : 'Původní postava';
      function choose(p) {
        editor?.dispose();
        editor = null;
        if (!selected.existing) draft = creatorLook(code);
        selected = p;
        tabs.hidden=details.hidden=false;
        contents.replaceChildren(tabs,details);
        for (const [i,b] of tabs.querySelectorAll('button').entries()) b.setAttribute('aria-pressed',String(available[i] === p));
        const source = p.local || !owner ? (nativeDisplay ? 'Na tomto počítači' : 'V tomto prohlížeči') : 'Na účtu';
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
        const relaxedSlot = !p.existing && p.local && profiles.find(other => !other.local && !other.existing);
        const usable = value => allowedChoice(value,null,hasPremium()) ? value : null;
        const fromAccount = usable(person?.look);
        const fresh = usable(draft) || usable(p.code) || fromAccount || starterLook(baseId(),hasPremium());
        if (!p.existing && !fresh) {
          // A previous save may still be playable. Keep its tab available,
          // but never leave its preview or start action on the new slot.
          code = '';
          stage.replaceChildren(noRoster);
          const retry = button('Zkusit znovu',async () => {
            retry.disabled = true;
            retry.textContent = 'Načítám postavy…';
            try { await retryPeople(); } catch { /* The same slot stays available for retry. */ }
            if (retry.isConnected) choose(p);
          },'fp-go');
          actions.replaceChildren(retry);
          contents.scrollTop = 0;
          return;
        }
        if (noRoster.isConnected) stage.replaceChildren(canvas,hint,view);
        let change;
        if (p.existing) {
          const missing = missingModel(p.code);
          if (missing) details.append(el('p','','Původní model se nenačetl. Dočasně použijeme náhradní vzhled.'));
          preview(validLook(p.code) || (!missing && validLook(person?.look)) || newPlayerLook(baseId()) || defaultLook(baseId()),false);
        } else {
          const fields = el('div','fp-fields');
          contents.append(fields);
          change = value => {
            const dice=button('Náhodná postava',null,'fp-random');
            const back=button('Zpět',null,'fp-back');
            const go=button('Začít v Pardubicích',null,'fp-go');
            actions.replaceChildren(back,dice,go);
            editor?.dispose();
            editor = creatorFields(fields,value,portrait,preview,{compact:true,go,back,dice,source:'creator/free',
              onStep(step) {
                detail=step===2 ? 'torso' : 'face';
                tabs.hidden=step!==0 || available.length===1;
                details.hidden=step!==0;
                const rules=contents.querySelector('.fp-rules');
                if (rules) rules.hidden=step!==2;
              },
              finish:value => { code = value; start('start'); }});
          };
          if (fromAccount) details.append(button('Použít vzhled z účtu', () => change(fromAccount),'fp-link'));
          const other = usable(relaxedSlot?.code);
          if (other && other !== fromAccount) details.append(button('Použít uložený vzhled', () => change(other),'fp-link'));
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
          if (!p.existing && !usable(code)) return;
          const slot = !realistic && relaxedSlot ? relaxedSlot : p;
          result = freeChoice(slot,code,action,realistic);
          if (!result) return error('Uložená hra se změnila. Zavři výběr a otevři ho znovu.');
          // Leave the stored identity intact when only its preview is a fallback.
          if (p.existing && missingModel(p.code) && action !== 'restart') delete result.freeLook;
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
        if (change) change(fresh);
        else buttons();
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
