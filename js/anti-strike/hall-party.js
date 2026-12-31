// The sorted roster and each individual ticket identify one preparation.
// A loading client never sends an acknowledgement until its view is usable.
const same=(a,b)=>Array.isArray(a) && a.length===b.length && b.every((v,i)=>a[i]===v);
const READY_MS=2300, STALL_MS=30000, MAX_PREPARE_MS=90000;
export const DREAM_MS=3200;
export const TIMEOUT='Příprava arény trvala příliš dlouho.';
const unavailable='Aréna není dostupná. Vstupenka se ruší.';

// Only completed work buys more time. Repeated heartbeats, including a
// prepared client waiting for a stalled peer, must still time out.
function progress(t,g,uid,value) {
  if(!Number.isInteger(value) || value>100 || value<=(g.progress.get(uid)??0))return;
  g.progress.set(uid,value);
  g.until=Math.min(g.deadline,t.localClock()+STALL_MS);
}

function prepare(t,id,players,seats) {
  const session={id,players,mode:t.mode,mapId:t.map.id};
  const now=t.localClock();
  const g=t.party={id,session,players,seats,until:now+STALL_MS,deadline:now+MAX_PREPARE_MS,ask:0,
    progress:new Map(),acks:new Set(),seen:new Set(),prepared:false};
  t.phase='forming';
  function loading(value) {
    if(t.party===g && !g.prepared && value<100)progress(t,g,t.net.uid,value);
  }
  function complete(ok) {
    if(t.party!==g)return;
    if(!ok)return t.cancel(unavailable);
    g.prepared=true;
    progress(t,g,t.net.uid,100);
    if(players[0]!==t.net.uid)t.send(players[0],'ack',{id});
  }
  try {
    const view=t.onPrepare ? t.onPrepare(session,loading) : true;
    if(view?.then)view.then(complete,()=>complete(false));
    else complete(view);
  } catch {complete(false);}
}

function launch(t,start) {
  t.phase='dream';
  t.start=start;
  t.party.ask=0;
  t.onDream?.();
  t.announce();
}

export function receiveParty(t,ev) {
  const {from:uid,id,kind,start}=ev;
  if(kind==='gather' && t.waiting) {
    const players=t.group(), seats=t.seats(players);
    if(players[0]!==uid || !players.includes(t.net.uid) || !same(ev.players,players) ||
       !same(ev.seats,seats))return;
    if(!t.party)prepare(t,id,players,seats);
    else if(t.party.id===id && t.party.prepared)t.send(uid,'ack',{id});
    return;
  }
  const g=t.party;
  if(!g || g.id!==id || !g.players.includes(uid) || !t.validParty())return;
  if(t.phase==='forming' && (kind==='ack' || kind==='ticket' && ev.ready)) {
    // The ticket pulse also acknowledges the first validated GPU frame.
    // This path uses the same session, roster and seat checks as an ack.
    const prepared=kind==='ack' || ev.prepared===true;
    if(prepared){
      progress(t,g,uid,100);
      if(g.players[0]===t.net.uid)g.acks.add(uid);
    } else if(ev.loading!==100)progress(t,g,uid,ev.loading);
  }
  if(kind==='launch' && g.players[0]===uid && g.prepared && t.phase==='forming' &&
      Number.isFinite(start) && Math.abs(start-t.clock())<1500)launch(t,start);
}

export function stepParty(t,now) {
  if(t.phase==='dream') {
    const {id,players,seen,session}=t.party;
    // Repeat the scheduled time until all members report the same transition.
    // Nobody may spend a ticket if a participant never received the launch.
    if(players[0]===t.net.uid && now>=t.party.ask) {
      for(const uid of players.slice(1))if(!seen.has(uid))t.send(uid,'launch',{id,start:t.start});
      t.party.ask=now+280;
    }
    if(now<t.start+DREAM_MS-1000)return;
    if(seen.size!==players.length-1)return t.cancel('Ne všichni potvrdili vstup.');
    if(now<t.start+DREAM_MS)return;
    let entered=false;
    try { entered=t.onEnter(session); } catch { /* release the reservation below */ }
    if(!entered)return t.cancel(unavailable);
    t.receipt=t.cost;
    t.release();
    t.peers.clear();
    return;
  }
  if(!t.waiting)return;
  const players=t.group(), seats=t.seats(players);
  const key=JSON.stringify([players,seats]);
  if(t.groupKey!==key){t.groupKey=key;t.stable=now;}
  if(!t.party && players.length>=2 && players[0]===t.net.uid && now-t.stable>=READY_MS)
    prepare(t,t.token(),players,seats);
  const g=t.party;
  if(!g)return;
  if(t.localClock()>=g.until)return t.cancel(TIMEOUT);
  if(g.players[0]!==t.net.uid)return;
  if(g.prepared && g.acks.size===g.players.length-1) {
    const start=Math.round(now+460);
    for(const uid of players.slice(1))t.send(uid,'launch',{id:g.id,start});
    launch(t,start);
  } else if(now>=g.ask) {
    for(const uid of players.slice(1))if(!g.acks.has(uid))t.send(uid,'gather',{id:g.id,players,seats});
    g.ask=now+530;
  }
}
