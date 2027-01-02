import { nativeDisplay } from './render-host.js';
import { confirmPanel, el, makePanel } from './panel.js';
import { account, onAccountChange, restoreAccount } from './account.js';
import { baseId } from './identity.js';
import { fmtPlayed } from './savegame.js';
import { kc } from './prices.js';
import { regionId } from './regions.js';
import { soloKey } from './account-saves.js';
import { NAME_LIMIT, characterName, nameConflict } from './free-slots.js';
import { createFreeCharacter, deleteFreeProfile, freeChoice, freeNameConflict, freeNameError, freeProfiles, nameFreeProfile } from './free-profiles.js';
import { preparePardubice } from './free-preload.js';
import { loading } from './loading/screen.js';
import { creatorLook, decodeLook, defaultLook, missingModel, validLook } from './characters/appearance.js';
import { allowedChoice, starterLook } from './premium/creator/model.js';
import { hasPremium } from './premium/access.js';

const button = (label, click, cls = '') => {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = click;
  return b;
};

export function chooseFreeCharacter() {
  return new Promise(resolve => {
    const scope = soloKey('');
    let {profiles,blocked} = freeProfiles();
    const owner = account()?.uid;
    const cz = regionId() === 'cz';
    if (!cz && !profiles.some(p => p.resume)) return resolve({redirect:true});
    let selected = profiles[0], code, zoom, portrait, result, timer, timeout, editor, rosterLoad;
    let confirming=false, ownerChanged=false, refreshRoster;
    const stopWarm = preparePardubice();
    const panel = makePanel({ title:'Moje postavy', onClose() {
      // confirmPanel temporarily closes its sibling. Keep the roster and
      // preview alive until the player answers.
      if (confirming) return;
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
      if (account()?.uid !== owner) {
        ownerChanged=true;
        panel.close();
      } else refreshRoster?.();
    });
    panel.root.classList.add('fp');
    panel.card.setAttribute('aria-label','Moje postavy');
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
      rosterLoad?.close();
      rosterLoad=null;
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
      rosterLoad=loading.characters(panel);
      try {
        const { loadPeople, peopleStats, PEOPLE_BASE } = await import('./characters/peopleload.js');
        if (!panel.isOpen) return;
        timer = setInterval(() => {
          const { avatars, total } = peopleStats();
          if (total) rosterLoad?.progress(avatars,total);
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
      const caption = el('strong','fp-caption');
      stage.append(caption);
      let detail='face', worn=0;
      function preview(next,closeup=zoom) {
        code = next;
        zoom = closeup;
        view.textContent = zoom ? 'Celá postava' : detail==='torso' ? 'Detail těla' : 'Detail tváře';
        portrait.setLook(worn ? {...decodeLook(code),worn} : code);
        portrait.focus(zoom ? detail : 'body');
      }
      portrait = makeStage(canvas);
      const form = el('div','fp-form'), contents = el('div','fp-scroll'), actions = el('div','fp-actions');
      form.append(contents,actions);
      panel.body.replaceChildren(stage,form);
      const source = local => local || !owner ? (nativeDisplay ? 'Na tomto počítači' : 'V tomto prohlížeči') : 'Na účtu';
      const active = () => panel.isOpen && soloKey('') === scope && account()?.uid === owner;
      function redirect() { result = {redirect:true}; panel.close(); }
      function heading(title) {
        refreshRoster=null;
        editor?.dispose();
        editor=null;
        panel.setTitle(title);
        panel.card.setAttribute('aria-label',title);
        detail='face';
        contents.replaceChildren();
        contents.scrollTop=0;
        actions.replaceChildren();
      }
      function rules(checked, change) {
        const label = el('label','fp-rules');
        const check = el('input');
        check.type = 'checkbox';
        check.checked = checked;
        check.onchange = () => change(check.checked);
        label.append(check,'Realistická pravidla');
        contents.append(label);
        return label;
      }
      function nameField(title,submit,value='') {
        const label = el('label','fp-name','Jméno postavy');
        const input = el('input');
        Object.assign(input,{type:'text',required:true,autocomplete:'off',maxLength:NAME_LIMIT,value});
        input.spellcheck=false;
        input.setAttribute('aria-label','Jméno postavy');
        label.append(input);
        const note = el('p','fp-warning');
        note.setAttribute('role','status');
        const go = button(title,async () => {
          if (!active() || go.disabled) return;
          const name = characterName(input.value);
          if (!name) {
            input.setAttribute('aria-invalid','true');
            note.textContent='Začni písmenem nebo číslicí. Můžeš použít i mezery, tečky, pomlčky a apostrofy.';
            input.focus();
            return;
          }
          let conflict=freeNameConflict(name);
          if (owner && conflict) {
            go.disabled=true;
            note.textContent='Ověřuji jméno…';
            await restoreAccount(true);
            if (!active() || !go.isConnected) return;
            note.textContent='';
            go.disabled=false;
            if (characterName(input.value)!==name) return;
            conflict=freeNameConflict(name);
          }
          if (conflict) {
            input.setAttribute('aria-invalid','true');
            note.textContent=nameConflict(conflict);
            input.focus();
            return;
          }
          submit(name,note);
        },'fp-go');
        input.oninput=() => { input.removeAttribute('aria-invalid'); note.textContent=''; };
        input.onkeydown=e => { if (!e.isComposing && e.key==='Enter') { e.preventDefault(); go.click(); } };
        contents.append(label,note);
        actions.append(go);
        return input;
      }
      function newButton() {
        const b=button('Nová postava',() => cz ? begin() : redirect(),'fp-new fp-link');
        b.setAttribute('aria-label','Nová postava');
        return b;
      }
      function deleteButton(p) {
        const remove=button('Smazat postavu',async () => {
          if (!active() || selected!==p || confirming || remove.disabled) return;
          confirming=true;
          const label=p.name || 'Bez jména';
          const confirmed=await confirmPanel({ title:'Smazat postavu?', danger:true, yes:'Smazat postavu',
            text:'Postava „'+label+'“ ('+source(p.local)+', '+p.place+') přijde o veškerý postup i inventář. Smazání nelze vrátit. Ostatní postavy a účet zůstanou zachované.' });
          confirming=false;
          panel.open();
          if (ownerChanged || !active()) return panel.close();
          if (!confirmed) return remove.focus();
          remove.disabled=true;
          status.textContent='Mažu postavu…';
          form.replaceChildren(status);
          panel.card.querySelector('button').focus();
          const deleted=await deleteFreeProfile(p);
          if (!active()) return;
          if (!deleted) return error('Smazání se nepodařilo ověřit. Zkontroluj připojení a načti hru znovu.');
          ({profiles,blocked}=freeProfiles());
          selected=profiles[0];
          form.replaceChildren(contents,actions);
          roster();
          actions.firstChild?.focus();
        },'fp-link fp-delete');
        return remove;
      }
      function roster(p=selected) {
        heading('Moje postavy');
        ({profiles,blocked}=freeProfiles());
        p=profiles.find(row=>row.id===p?.id) ?? profiles[0];
        view.hidden=!p;
        selected=p;
        refreshRoster=() => {
          if (!active() || !contents.isConnected || contents.querySelector('input[type=text]')) return;
          const next=freeProfiles();
          if (next.blocked!==blocked || next.profiles.length!==profiles.length ||
              next.profiles.some((row,i)=>row.stamp!==profiles[i].stamp)) roster();
        };
        worn=0;
        caption.textContent=p?.name || '';
        if (blocked) contents.append(el('p','fp-warning','Některou uloženou hru nelze načíst. Její data zůstanou zachovaná.'));
        if (!p) {
          const first=starterLook(baseId(),hasPremium());
          if (!first) {
            portrait.dispose();
            return error('Nové postavy se nepodařilo načíst.',true);
          }
          preview(first,false);
          contents.append(el('h3','fp-empty','Začni v Pardubicích'),
            el('p','fp-details','Zvol si jméno a vzhled své první postavy. Každá další bude mít vlastní uloženou hru.'));
          const create=newButton();
          create.className='fp-go fp-new';
          actions.append(create);
          return;
        }
        const tabs = el('div','fp-tabs');
        tabs.setAttribute('role','group');
        tabs.setAttribute('aria-label','Uložené postavy');
        for (const row of profiles) {
          const label=row.name || 'Bez jména';
          const b=button('',() => {
            if (row===p) return;
            const y=contents.scrollTop;
            roster(row);
            contents.scrollTop=row.name ? y : 0;
            contents.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
          },'fp-profile');
          b.setAttribute('aria-pressed',String(row===p));
          b.setAttribute('aria-label',label);
          b.append(el('strong','',label),el('span','',row.place),
            el('small','',kc(row.state.money)+' · '+fmtPlayed(row.state.played)));
          tabs.append(b);
        }
        contents.append(tabs);
        const details=el('div','fp-details');
        details.append(el('p','',source(p.local)));
        const missing=missingModel(p.code);
        if (missing) details.append(el('p','','Původní model se nenačetl. Dočasně použijeme náhradní vzhled.'));
        contents.append(details);
        let realistic=p.realistic;
        function showLook() {
          worn=p.state.wardrobe[realistic ? 'paid' : 'free'].worn;
          preview(validLook(p.code) || defaultLook(baseId()),false);
        }
        showLook();
        if (!p.name) {
          details.append(el('p','','Pojmenuj postavu. Vzhled i postup zůstanou zachované.'));
          const input=nameField('Uložit jméno',async (name,note) => {
            const saved=nameFreeProfile(p,name);
            if (!saved) {
              note.textContent='Jméno se nepodařilo uložit. Zkontroluj volné místo a otevři výběr znovu.';
              return;
            }
            if (owner && !saved.local) {
              actions.inert=true;
              note.textContent='Ukládám postavu…';
              const issue=await freeNameError(saved);
              actions.inert=false;
              if (!active() || !input.isConnected) return;
              if (issue) { note.textContent=issue; return; }
            }
            roster(saved);
            actions.firstChild.focus();
          });
          actions.append(newButton());
          if (tabs.scrollHeight>contents.clientHeight/2) contents.prepend(input.parentElement,input.parentElement.nextSibling);
          contents.append(deleteButton(p));
          return;
        }
        if (!p.local) rules(realistic,value => { realistic=value; showLook(); });
        function start(action) {
          if (!active()) return;
          result = freeChoice(p,code,action,realistic);
          if (!result) return error('Uložená hra se změnila. Zavři výběr a otevři ho znovu.');
          if (missing) delete result.freeLook;
          panel.close();
        }
        function confirm() {
          if (!cz) return redirect();
          actions.replaceChildren(el('p','','Nahradíš postup a inventář postavy „'+p.name+'“. Vzhled zůstane stejný.'),
            button('Potvrdit nový začátek',() => start('restart'),'fp-go fp-play'),
            button('Zpět',() => roster(p),'fp-link'));
          actions.lastChild.focus();
        }
        if (cz && p.saved) contents.append(button('Přehrát filmový úvod',() => start('replay'),'fp-link fp-play'));
        if (p.resume && cz) contents.append(button('Začít znovu v Pardubicích',confirm,'fp-link'));
        contents.append(deleteButton(p));
        const primary = p.resume ? button('Pokračovat, kde jsem skončil',() => start('resume'),'fp-go')
          : button('Začít v Pardubicích',() => cz ? start('start') : redirect(),'fp-go');
        if (p.resume || cz) primary.classList.add('fp-play');
        actions.append(primary,newButton());
      }

      function begin(value='',draft,warning='') {
        heading('Nová postava');
        view.hidden=true;
        caption.textContent='';
        worn=0;
        const premium=hasPremium();
        const person=account()?.character;
        const fresh=(allowedChoice(draft,null,premium) && draft) || (allowedChoice(person?.look,null,premium) && person.look)
          || starterLook(baseId(),premium);
        const back=button('Zpět',() => roster(),'fp-link');
        if (!fresh) {
          contents.append(el('p','fp-warning','Nové postavy se nepodařilo načíst.'));
          const retry=button('Zkusit znovu',async () => {
            retry.disabled=true;
            try { await retryPeople(); } catch { /* Allow another attempt. */ }
            if (retry.isConnected) begin(value,draft);
          },'fp-go');
          actions.append(retry,back);
          return;
        }
        preview(fresh,false);
        contents.append(el('p','fp-details',source(false)+' · Pardubice'));
        if (warning) contents.append(el('p','fp-warning',warning));
        const input=nameField('Vybrat vzhled',name => edit(name,fresh),value);
        actions.append(back);
        input.focus();
      }
      function edit(name,look) {
        heading('Nová postava');
        caption.textContent=name;
        let realistic=true;
        const fields=el('div','fp-fields');
        const back=button('Zpět',null,'fp-back');
        const go=button('Začít v Pardubicích',null,'fp-go');
        const status=el('p','fp-warning');
        status.setAttribute('role','status');
        const fromAccount=creatorLook(account()?.character?.look);
        const copy=button('Použít vzhled z účtu',() => edit(name,fromAccount),'fp-link');
        contents.append(fields);
        if (fromAccount) contents.append(copy);
        const rule=rules(true,value => { realistic=value; });
        contents.append(status);
        actions.append(back,go);
        editor=creatorFields(fields,look,portrait,preview,{compact:true,go,back,source:'creator/free',
          cancel:() => begin(name,code),
          onStep(step) {
            go.classList.toggle('fp-play',step===2);
            view.hidden=step===0;
            detail=step===2 ? 'torso' : 'face';
            rule.hidden=step!==2;
            copy.hidden=step!==0 || !allowedChoice(fromAccount,null,hasPremium());
          },
          async finish(value) {
            if (!active() || form.inert || !allowedChoice(value,null,hasPremium())) return;
            const conflict=freeNameConflict(name);
            if (conflict) return begin(name,value,nameConflict(conflict));
            const choice=createFreeCharacter(name,value,realistic,scope);
            if (!choice) {
              status.textContent='Postavu se nepodařilo uložit. Zkontroluj volné místo a zkus to znovu.';
              status.scrollIntoView?.({block:'nearest'});
              return;
            }
            if (owner) {
              form.inert=true;
              go.textContent='Ukládám postavu…';
              const issue=await freeNameError(choice);
              form.inert=false;
              if (!active() || !go.isConnected) return;
              if (issue) return begin(name,value,issue);
            }
            result=choice;
            panel.close();
          }});
        fields.querySelector('.atc-cr-step').focus({preventScroll:true});
      }
      roster();
    }
    load();
  });
}
