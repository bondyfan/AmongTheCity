import { publish } from './client.js';
import { errorText } from './panels.js';

// A finish owns its ticket, final trace and status elements. Restarting may
// detach those elements, but must never redirect a late reply to another run.
export function saveFinish(display,name,ticket,trace) {
  if (!ticket) return display.message('Trénink. Čas se do žebříčku nezapsal.');
  let busy=false;
  async function send() {
    if (busy) return;
    busy=true;
    display.message('Ukládám čas a záznam jízdy…');
    try {
      display.success(await publish(name,ticket,trace));
    } catch (e) {
      busy=false;
      display.message(errorText(e),send);
    }
  }
  send();
}
