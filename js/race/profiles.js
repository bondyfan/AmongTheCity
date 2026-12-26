import { validId } from '../../server-city/races/course.js';

// Keep the verified rider in memory for this sign-in only. Losing the socket
// is not a logout. A different account, even briefly, invalidates the run.
export function profiles({socialState,onSocial},guest) {
  let current, selected;
  const tickets=new Map();
  function update({uid,rider}) {
    const known=uid && validId(rider) ? rider : null;
    if (!current || uid!==current.uid || (known && current.rider && known!==current.rider)) {
      current={uid,rider:known};
      tickets.clear();
    } else if (known) current.rider=known;
  }
  update(socialState());
  onSocial(update);
  function check(owner) {
    if (!owner || owner!==current) throw Error('Účet se změnil. Spusť nový závod.');
  }
  async function resolve(owner) {
    check(owner);
    if (!owner.uid) return owner.rider ??= guest();
    if (!owner.rider) {
      await new Promise(done=>{
        const stop=onSocial(()=>{ if (owner!==current || owner.rider) finish(); });
        const timer=setTimeout(finish,2500);
        function finish() { clearTimeout(timer); stop(); done(); }
      });
    }
    check(owner);
    return owner.rider;
  }
  return {
    get current() { return current; },
    select() {
      selected=current;
      return ()=>{ selected=null; };
    },
    async board(post) {
      const owner=current,rider=await resolve(owner);
      check(owner);
      // The public page can still load when account sync is unavailable.
      const board=await post('board',{rider:rider || crypto.randomUUID()});
      check(owner);
      if (!rider) board.best=null;
      return board;
    },
    async begin(post) {
      const owner=selected ?? current;
      const rider=await resolve(owner);
      check(owner);
      if (!rider) throw Error('Profil závodníka není připojený. Jedeš trénink.');
      const result=await post('start',{rider});
      check(owner);
      if (!validId(result.ticket)) throw Error('Start se nepodařilo potvrdit.');
      if (tickets.size>=32) tickets.delete(tickets.keys().next().value);
      tickets.set(result.ticket,owner);
      return result;
    },
    async publish(post,name,ticket,trace) {
      const owner=tickets.get(ticket);
      check(owner);
      const result=await post('finish',{rider:owner.rider,name,ticket,trace});
      check(owner);
      if (!validId(result.runId)) throw Error('Server nepotvrdil uložení jízdy.');
      tickets.delete(ticket);
      return result;
    },
  };
}
