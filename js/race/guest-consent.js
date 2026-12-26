// An invitation and its server reply can arrive in either order. The reply
// alone cannot launch, and neither can a match after a reconnect or a reload.
export function incoming(s,now) {
  const i=s.invite;
  return s.connected && s.uid && !s.match && i?.id && i.to===s.uid &&
    i.from && i.from!==s.uid && i.expiresAt>now ? i : null;
}

export function sameDuel(s,self,match) {
  return !!(self && s.connected && self===s.uid && match?.id &&
    s.match?.id===match.id && s.match.role===match.role && s.match.uid===match.uid);
}

export function guestConsent(channel,{available,launch,notice}) {
  const {socialState,serverNow,socialAction}=channel;
  let pending=null,closed=false;
  const send=(action,id)=>socialAction(action,{id}).catch(()=>{});
  function cancel(message) {
    const p=pending;
    if (!p) return;
    pending=null;
    const s=socialState();
    if (s.connected && s.uid===p.self) send('leave',p.id);
    if (message) notice(message);
  }
  function check() {
    const p=pending;
    if (!p) return;
    const s=socialState(),m=s.match;
    if (!s.connected || s.uid!==p.self || s.rider!==p.rider ||
        serverNow()>=p.until || !available(p.source)) return cancel('Pozvání už není dostupné.');
    if (!m) {
      if (p.matched || s.invite?.id!==p.id) cancel('Pozvání bylo zrušeno.');
      return;
    }
    if (m.id!==p.id || m.uid!==p.from || m.role!=='guest') return cancel('Pozvání už neplatí.');
    p.matched=true;
    if (!p.accepted) return;
    // Close may unsubscribe synchronously inside launch().
    pending=null;
    try {
      if (launch({...p.choice,live:m},p.source)===true) return;
    } catch (e) { console.warn('[duel] start',e); }
    send('leave',p.id);
    notice('Závod se nepodařilo spustit. Zkontroluj připojení a uložení hry.');
  }
  function accept(id,source,prepare) {
    const s=socialState(), now=serverNow(), i=incoming(s,now);
    if (closed || pending || !i || i.id!==id || !s.rider || !available(source)) return false;
    const choice=prepare();
    if (!choice) return false;
    const p=pending={id,source,choice,self:s.uid,from:i.from,rider:s.rider,until:Math.min(i.expiresAt,now+15000)};
    socialAction('acceptInvite',{id}).then(()=>{
      if (p!==pending) return;
      p.accepted=true;
      check();
    },()=>{ if (pending===p) cancel('Pozvání se nepodařilo potvrdit.'); });
    return true;
  }
  function decline(id) {
    if (closed || pending || incoming(socialState(),serverNow())?.id!==id) return false;
    send('declineInvite',id);
    return true;
  }
  return {accept,decline,cancel,check,get waiting(){return !!pending;},
    left(id){ if (pending?.id===id) cancel('Soupeř odešel.'); },
    close(){ closed=true; cancel(); }};
}
