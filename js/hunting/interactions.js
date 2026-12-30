// Reuse the game's one action hint. Keep the same touch target across HUD
// refreshes so a finger can actually complete a tap on the secondary action.
export function huntHint(hint,offer,mobile,alternate) {
  hint.classList.remove('hidden');
  const label=offer.label, alt=offer.alt?.label, note=offer.note ?? '';
  const key=document.createElement('kbd');
  key.textContent=mobile?'Akce':'E';
  if(mobile && alt && hint.querySelector('button')?.textContent===alt &&
      (hint.querySelector('small')?.textContent ?? '')===note && hint.firstElementChild?.nextSibling?.textContent===' '+label) return;
  hint.replaceChildren(key,' '+label);
  if(!alt) return;
  hint.append(' · ');
  if(mobile) {
    const button=document.createElement('button');
    button.type='button';
    button.style.cssText='pointer-events:auto;touch-action:manipulation;padding:9px;color:inherit;background:#ffffff20;border:1px solid #ffffff50;border-radius:8px';
    button.textContent=alt;
    button.onclick=alternate;
    hint.append(button);
  } else {
    const other=document.createElement('kbd');
    other.textContent='F';
    hint.append(other,' '+alt);
  }
  if(note) {
    const line=document.createElement('small');
    line.style.cssText='display:block;color:#cad9ef;text-align:center';
    line.textContent=note;
    hint.append(line);
  }
}

// A private shop visit captures keyboard E for exit. Give the counter first
// refusal, leaving Escape and walking back through the door unchanged.
export function visitButcher(open,hunt,hint,mobile) {
  const keys=event=>{
    if(event.code!=='KeyE' || event.metaKey || event.ctrlKey || !hunt.held) return;
    const offer=hunt.offer();
    if(!offer) return;
    event.stopImmediatePropagation();
    if(!event.repeat && !hunt.blocked) offer.run();
  };
  window.addEventListener('keydown',keys,true);
  let room;
  try {room=open();}
  catch(error) {window.removeEventListener('keydown',keys,true);throw error;}
  const exit=mobile?'Akce ven':'E ven';
  let last='';
  return {...room,
    step(dt,aspect) {
      if(!room.step(dt,aspect)) return false;
      if(hunt.held) {
        const offer=hunt.offer();
        const label=offer?.label??'Přistup k pultu · '+exit;
        if(label!==last) {
          if(offer) huntHint(hint,offer,mobile);
          else hint.textContent=label;
          last=label;
        }
      } else if(last) {
        hint.append(' · '+exit);
        last='';
      }
      return true;
    },
    dispose() {
      window.removeEventListener('keydown',keys,true);
      room.dispose();
    },
  };
}
