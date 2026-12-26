import { errorText, publish } from './client.js';

// A finish owns its ticket, final trace and status elements. Restarting may
// detach those elements, but must never redirect a late reply to another run.
export function saveFinish(display,name,ticket,trace,onSaved) {
  if (!ticket) return display.message('Trénink. Čas se do žebříčku nezapsal.');
  let busy=false;
  async function send() {
    if (busy) return;
    busy=true;
    display.message('Ukládám čas a záznam jízdy…');
    let response;
    try {
      response=await publish(name,ticket,trace);
    } catch (e) {
      busy=false;
      display.message(errorText(e),send);
      return;
    }
    // A duel notification cannot cause a second leaderboard submission.
    if (onSaved) Promise.resolve().then(()=>onSaved(response)).catch(()=>{
      display.message('Čas je uložený. Výsledek souboje se nepodařilo potvrdit.');
    });
    display.success(response);
  }
  return send();
}
