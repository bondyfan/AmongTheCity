// Only an invitation sent by this panel can start a host. An incoming
// invitation and an already running match belong to other controllers.
export function hostInvite(channel,{waiting,ended,accepted}) {
  const {socialState,socialAction,onSocial,onDuel,serverNow}=channel;
  let pending,timer,missing;
  function release() {
    pending=null;
    clearInterval(timer);
    clearTimeout(missing);
    missing=null;
  }
  function cancelServer(p) {
    const s=socialState();
    if (!p.id || !s.connected || s.uid!==p.owner) return;
    const leave=()=>socialAction('leave',{id:p.id}).catch(()=>{});
    if (s.match?.id===p.id) return leave();
    socialAction('cancelInvite',{id:p.id}).catch(()=>{
      // The other side may have accepted while cancellation was in flight.
      if (socialState().uid===p.owner && socialState().connected) leave();
    });
  }
  function cancel(message='Pozvánku jsi zrušil.',notify=true) {
    const p=pending;
    if (!p) return;
    release();
    p.cancelled=true;
    if (notify) cancelServer(p);
    ended(message);
  }
  function observe(s) {
    const p=pending;
    if (!p) return;
    if (s.uid!==p.owner) return cancel('Účet se změnil. Pozvánka už neplatí.',false);
    if (!s.connected) return cancel('Spojení se přerušilo. Pozvi přítele znovu.',false);
    if (s.rider!==p.rider) return cancel('Profil závodníka se změnil. Pozvi přítele znovu.');
    const i=s.invite, m=s.match;
    if (i?.from===p.owner && i.to===p.uid && (!p.id || i.id===p.id)) {
      p.id=i.id;
      p.seen=true;
      p.until=i.expiresAt;
    }
    if (!s.friends.some(f=>f.uid===p.uid && f.online))
      return cancel('Přítel už není dostupný.');
    if (p.confirmed && p.id && m?.role==='host' && m.id===p.id && m.uid===p.uid) {
      release();
      if (!accepted(m,p.choice)) cancelServer(p);
      return;
    }
    // The clock estimate may be a few milliseconds behind the server.
    const left=Math.min(30,Math.ceil((p.until-serverNow())/1000));
    if (!Number.isFinite(left) || left<=0) return cancel('Čas na přijetí pozvánky vypršel.');
    if (p.confirmed && p.seen && i?.id!==p.id) {
      // Some transports deliver removal and match in separate frames.
      missing ??= setTimeout(()=>cancel('Přítel pozvánku nepřijal.',false),450);
      return;
    }
    clearTimeout(missing);
    missing=null;
    waiting(p.name,p.seen ? left : null);
  }
  const stop=onSocial(observe);
  const stopDuel=onDuel(event=>{
    if (event.type==='left' && pending?.id && event.id===pending.id) cancel('Přítel odešel.',false);
  });
  async function send(uid,prepare) {
    const s=socialState(), friend=s.friends.find(f=>f.uid===uid);
    if (pending) return;
    if (!s.connected || !s.uid || !s.rider || !friend?.online) return ended('Přítel není dostupný.');
    if (s.invite || s.match) return ended('Nejdřív dokonči předchozí pozvánku nebo závod.');
    const choice=prepare();
    if (!choice) return;
    const p=pending={uid,owner:s.uid,rider:s.rider,name:friend.name,choice,until:serverNow()+16000};
    waiting(p.name,null);
    timer=setInterval(()=>observe(socialState()),500);
    try {
      const reply=await socialAction('invite',{uid});
      const id=reply?.invite?.id ?? reply?.id;
      if (p.cancelled && (!p.id || (id && p.id!==id))) {
        const i=socialState().invite;
        p.id=id || (i?.from===p.owner && i.to===uid ? i.id : null);
        cancelServer(p);
      }
      if (p!==pending) return;
      // A late state for an earlier invitation to the same person is not
      // authority to start. Bind this gesture to its acknowledged request.
      if (id && p.id!==id) { p.id=id; p.seen=false; }
      p.confirmed=true;
      observe(socialState());
    } catch (e) {
      if (pending===p) cancel(e.message || 'Pozvánku se nepodařilo odeslat.');
    }
  }
  return {
    send,cancel,
    get busy(){ return !!pending; },
    dispose() { stop(); stopDuel(); cancel(); },
  };
}
