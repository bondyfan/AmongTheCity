import { el } from '../panel.js';
import { formatTime } from '../../server-city/races/course.js';
import { button } from './panels.js';

// Keep the leaderboard, share link and upload retry controls owned by saveFinish.
export function duelResult(body,duel) {
  const box=el('div','db-note');
  const status=el('strong'), peer=el('div');
  const leave=button('Ukončit čekání',()=>{
    duel.close('Čekání ukončeno. Duel nemá výsledek.');
    update();
  });
  box.setAttribute('role','status');
  box.append(status,peer,leave);
  body.prepend(box);
  let previous;
  function update() {
    const {mine,theirs,closed,reason,name}=duel;
    if (previous && previous.mine===mine && previous.theirs===theirs && previous.closed===closed) return;
    previous={mine,theirs,closed};
    let text;
    const gap=Math.abs(mine-theirs);
    if (mine && theirs) text=mine===theirs ? 'Remíza' :
      (mine<theirs ? 'Výhra' : 'Prohra')+' o '+(gap<10 ? gap+' ms' : formatTime(gap));
    else if (closed) text=reason || 'Duel nedokončen.';
    else text=mine ? 'Čekám na soupeře' : 'Čekám na potvrzení času';
    const line=name+' · '+(theirs ? formatTime(theirs) : closed ? 'bez času' : 'na trati');
    if (status.textContent!==text) status.textContent=text;
    if (peer.textContent!==line) peer.textContent=line;
    if (leave.hidden!==closed) leave.hidden=closed;
  }
  update();
  return update;
}
