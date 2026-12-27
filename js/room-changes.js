// One bounded, region-local ledger per live session. Events use the existing
// stamped relay. Ask after boot, when streamed world consumers are ready.
// A late join receives values, never a replay of sounds, actions or rewards.
// A crack shared by both histories counts once. Keep the higher count
// of repeated impacts at an identical point, up to the pane's breaking point.
export function mergeCracks(a,b) {
  const values=new Map();
  for (const list of [a,b]) {
    const seen=new Map();
    for (const hit of list) {
      const key=JSON.stringify(hit), n=seen.get(key)??0;
      seen.set(key,n+1);
      values.set(key+'#'+n,hit);
    }
  }
  // The pane renderer seeds each branch from its index. Preserve the
  // original order for a complete history, sort only concurrent branches.
  if (values.size===a.length) return a;
  if (values.size===b.length) return b;
  return [...values.keys()].sort().slice(0,3).map(k=>values.get(k));
}

const timedVehicle = row => (row[0]==='park' && row[4][8]) || (row[0]==='bike' && row[4][10]);

export class RoomChanges {
  constructor(net) {
    this.net=net;
    this.rows=new Map();
    this.handlers=new Map();
    this.replies=new Map();
    this.cooldown=new Map();
    this.clock=0;
    this.retired=new Map();
    this.recent=new Set();
  }
  register(kind, valid, apply, merge) {
    this.handlers.set(kind,{valid,apply,merge});
  }
  retire(kind,key) {
    const id=kind+'|'+key,old=this.rows.get(id);
    if (!old) return;
    this.rows.delete(id);
    // Keep a small revision watermark against delayed replies from another peer.
    this.recent.delete(id);
    this.retired.set(id,{n:old[2],born:old[5]?.born});
    if (this.retired.size>1024) this.retired.delete(this.retired.keys().next().value);
  }
  put(kind,key,data,time) {
    const row=[kind,key,++this.clock,this.net.uid,data];
    if (time) row.push(time);
    if (!this.accept(row,true)) return false;
    this.net.net.sendEvent({type:'change',row:this.rows.get(kind+'|'+key)});
    return true;
  }
  accept(row,local=false,replay=false) {
    if (!Array.isArray(row) || (row.length!==5 && row.length!==6)) return false;
    const incoming=row;
    const [kind,key,n,author,data]=row, h=this.handlers.get(kind);
    if (!h || typeof key!=='string' || key.length>128 || !Number.isSafeInteger(n) || n<1 ||
        n>1e12 || typeof author!=='string' || !/^[\w:-]{1,40}$/.test(author) ||
        !Array.isArray(data) || JSON.stringify(row).length>1450 || !h.valid(key,data)) return false;
    const id=kind+'|'+key, old=this.rows.get(id);
    const past=this.retired.get(id);
    if (past && (row[5] && past.born!=null ? row[5].born<=past.born : n<=past.n)) return false;
    if (row.length===6 ? !this.repairs?.valid(kind,row[5]) : kind==='repair') return false;
    if (old) {
      const behind=old[2]>n || (old[2]===n && old[3]>=author);
      if (h.merge) {
        const first=behind ? old : row, second=behind ? row : old;
        const value=h.merge(first[4],second[4]);
        if (behind && JSON.stringify(value)===JSON.stringify(old[4])) return false;
        row=[kind,key,first[2],first[3],value];
        const stamp=first[5]?.born>= (second[5]?.born??0) ? first[5] : second[5];
        if (stamp) row.push(stamp);
        if (local && JSON.stringify(value)!==JSON.stringify(data)) local=false;
      } else if (behind) return false;
    }
    this.clock=Math.max(this.clock,n);
    this.rows.delete(id);
    this.rows.set(id,row);
    // Timed records retire on their own deadline. Evicting a live timer here
    // would leave a parked car or missing pane behind with no way to reset it.
    this.recent.delete(id);
    if (!row[5] && !timedVehicle(row)) {
      this.recent.add(id);
      if (this.recent.size>512) {
        const first=this.recent.values().next().value;
        const oldest=this.rows.get(first);
        if (oldest) this.retire(oldest[0],oldest[1]);
        else this.recent.delete(first);
      }
    }
    if (row[5]) this.repairs.receive(row);
    // The highest revision and the hit that lowered HP can have different
    // authors. Keep the original validated event for matching a hull report.
    if (!local) h.apply(key,row[4],replay,incoming);
    return true;
  }
  receive(ev) {
    if (ev.type==='change') {
      if (ev.row?.[3]===ev.from) this.accept(ev.row);
    } else if (ev.type==='changes' && Array.isArray(ev.rows) && ev.rows.length<=32) {
      if (ev.from!==this.asked) return;
      this.answered=true;
      for (const row of ev.rows) this.accept(row,false,true);
    } else if (ev.type==='needChanges' && this.net.remotes.has(ev.from)) {
      const now=performance.now();
      if (now<(this.cooldown.get(ev.from)??0)) return;
      this.cooldown.set(ev.from,now+5000);
      const vehicles=[],other=[];
      for (const [id,row] of this.rows) (row[0]==='park' || timedVehicle(row) ? vehicles : other).push(id);
      this.replies.set(ev.from,vehicles.concat(other));
    }
  }
  tick() {
    const peers=this.net.remotes;
    if (!peers.size) { this.asked=null;this.replies.clear();this.cooldown.clear();return; }
    if (!this.asked || !peers.has(this.asked) || (!this.answered && performance.now()>this.retry)) {
      const source=[...peers.values()].filter(r=>r.state?.sync===1)
        .sort((a,b)=>a.state.joined-b.state.joined)[0];
      if (source) {
        this.asked=source.uid;
        this.answered=false;
        this.retry=performance.now()+6000;
        this.net.net.sendEvent({type:'needChanges'},source.uid);
      }
    }
    for (const uid of this.cooldown.keys()) if (!peers.has(uid)) this.cooldown.delete(uid);
    if (!this.replies.size || performance.now()<this.next) return;
    this.next=performance.now()+120;
    const [uid,pending]=this.replies.entries().next().value;
    if (!peers.has(uid)) { this.replies.delete(uid); return; }
    let bytes=0;
    const rows=[];
    while (pending.length && rows.length<32) {
      const current=this.rows.get(pending[0]);
      if (!current) { pending.shift(); continue; }
      if (current[5]) current[5]=this.repairs.timing(current[0],current[1])??current[5];
      const size=JSON.stringify(current).length+1;
      if (bytes+size>3400) break;
      bytes+=size;
      pending.shift();
      rows.push(current);
    }
    if (!pending.length) this.replies.delete(uid);
    this.net.net.sendEvent({type:'changes',rows},uid);
  }
}
