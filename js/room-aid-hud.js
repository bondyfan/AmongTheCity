import { charge } from './playrules.js';
import { PRICE } from './prices.js';

export function aidHud() {
  const fee=charge(PRICE.hospital.fee);
  const box=document.createElement('div');
  box.id='room-aid';
  box.hidden=true;
  box.setAttribute('role','status');
  box.innerHTML='<strong></strong><span></span><div><kbd>H</kbd> <b></b></div>';
  document.body.append(box);
  const title=box.querySelector('strong'), detail=box.querySelector('span'), action=box.querySelector('b');
  function label(el,value) {
    if (el.textContent!==value) el.textContent=value;
  }
  return state=>{
    if (!state) { if (!box.hidden) box.hidden=true; return; }
    const {mine,name,meters,remaining,phase,by,calling}=state;
    const target=mine ? 'Čekáš na pomoc' : name+' · '+meters.toFixed(1).replace('.',',')+' m';
    const sent=remaining!==null;
    let message=mine ? 'Hráč nebo kolemjdoucí do 10 m může zavolat sanitku.' : 'Potřebuje pomoc';
    if (sent) {
      if (remaining>0) message='Sanitka přijede za '+remaining+' s';
      else if (phase==='aid') message=mine ? 'Záchranáři tě oživují' : 'Probíhá oživování';
      else if (phase==='examine') message='Posádka vyšetřuje pacienta';
      else message='Sanitka je na místě';
    } else if (calling) message='Voláš sanitku…';
    label(title,state.offline ? 'Spojení přerušeno' : sent ? message : target);
    label(detail,state.offline ? 'Pro pokračování zásahu se znovu připoj.' :
      sent ? (mine ? 'Sanitku volá '+by : target) : message);
    label(action,mine ? 'Do nemocnice · '+(fee ? fee+' Kč' : 'zdarma') : 'Zavolat sanitku');
    const hideAction=!mine && (sent || calling);
    if (action.parentElement.hidden!==hideAction) action.parentElement.hidden=hideAction;
    const role=mine ? 'patient' : 'helper';
    if (box.dataset.role!==role) box.dataset.role=role;
    const mode=sent ? 'yes' : 'no';
    if (box.dataset.sent!==mode) box.dataset.sent=mode;
    if (box.hidden) box.hidden=false;
  };
}
