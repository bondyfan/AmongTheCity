// The room already relays the latest state of each connected player, keyed
// by their authenticated uid. Match only open bookings on the same route.
// Commit one departure time on the room clock, then carry the manifest
// across the page switch. No passenger can skip for someone else.
export const cabinRows = [14,13,16,12,17,11,18,9,20,8,21,7,22,6,23,5,24,4,25,3,26,2,27,15,19,10,28,29];
const seats = cabinRows.map(n => n+'A');
const byTicket = (a,b) => a.stamp-b.stamp || (a.uid < b.uid ? -1 : 1);
const time = (t, now) => Number.isFinite(t) && t > now-3600000 && t <= now+5000;

export function flightParty(net, dir, now, saved) {
  const uid = net.uid;
  const f = {dir, stamp:saved?.stamp ?? Math.round(now), seat:saved?.seat ?? '14A',
    leg:saved ? 1 : 0, group:saved?.group, ready:false};
  const started = now;
  let members = [], voted = 0, prepared = 0, skipUsed = false;
  let waitSince = 0, last = 0;
  const collect = () => {
    const list = [{...f, uid}];
    for (const [id,r] of net.remotes) {
      const p = r.state?.fly;
      if (p?.dir !== dir || p.leg !== f.leg || !seats.includes(p.seat) || !time(p.stamp,last)) continue;
      list.push({...p, uid:id});
    }
    return list.sort(byTicket);
  };
  function update(t, ready, landingReady=false, seated=false) {
    last=t;
    f.ready = ready;
    f.landing = landingReady;
    const all = collect();
    if (!f.group) {
      // Only accept a manifest which includes our current ticket. A late
      // buyer must not follow the preceding departure of the same route.
      const source = all.find(p => p.group?.uids?.[0] === p.uid && Array.isArray(p.group.uids)
        && p.group.uids.length <= seats.length && p.group.uids.includes(uid)
        && time(p.group.at,t) && p.group.at >= f.stamp && ready);
      if (source) f.group = source.group;
    }
    if (!f.group) {
      members = all.filter(p=>!p.group);
      const earlier = members.slice(0,members.findIndex(p=>p.uid===uid));
      if (!seated && earlier.some(p=>p.seat===f.seat)) {
        const used = new Set(members.filter(p=>p.uid!==uid).map(p=>p.seat));
        f.seat = seats.find(s=>!used.has(s)) ?? f.seat;
      }
      prepared = members.filter(p=>p.ready).length;
      if (ready && !waitSince) waitSince=t;
      if (ready && ((prepared===members.length && members[0].uid===uid) || t-waitSince>300000)) {
        f.group = {uids:members.filter(p=>p.ready).map(p=>p.uid),at:Math.round(t+1600)};
      }
      return;
    }
    const group=f.group;
    const matching = all.filter(p=>group.uids.includes(p.uid) && p.group?.at===group.at);
    // Allow slower browsers to finish loading before starting final approach.
    if (f.leg && !f.arriveAt) {
      members=matching;
      const announced=matching.find(p=>time(p.arriveAt,t));
      if (announced) f.arriveAt=announced.arriveAt;
      else if (ready && ((matching[0]?.uid===uid && matching.length===group.uids.length &&
        matching.every(p=>p.ready)) || t-started>35000))
        f.arriveAt=Math.round(t+1200);
      if (!f.arriveAt) return;
    }
    members=matching;
    voted=members.filter(p=>p.vote).length;
    const unanimous = key => members.every(p=>p[key]) &&
      group.uids.every(id=>!net.remotes.has(id) || members.some(p=>p.uid===id));
    // Repeat the decision in state packets until everyone has received it.
    // The first remaining ticket coordinates after a disconnect.
    for(const [key,flag] of [['skipAt','vote'],['descentAt','landing']]) {
      if(f[key] || !f[flag]) continue;
      const other = members.find(p=>time(p[key],t));
      if(other) f[key]=other[key];
      else if (members[0]?.uid===uid && unanimous(flag)) f[key]=Math.round(t+950);
    }
  }
  update(now,false);
  return {
    update,
    get state(){return f;},
    get seat(){return f.seat;},
    get start(){return f.leg ? f.arriveAt : f.group?.at;},
    get count(){return members.length;},
    get waiting(){return 'Připraveno '+prepared+'/'+members.length;},
    get offer(){return members.length>1 ? 'Přeskočit společně · '+voted+'/'+members.length : 'Přeskočit let';},
    vote(){f.vote=true;},
    skipped(t){
      if(skipUsed || !f.skipAt || t<f.skipAt) return false;
      skipUsed=true;
      return true;
    },
    carry(){return {group:f.group, stamp:f.stamp, seat:f.seat};},
    includes(id,p){
      if(p?.dir!==dir || p.leg!==f.leg) return false;
      return f.group ? f.group.uids.includes(id) && p.group?.at===f.group.at : !p.group;
    },
  };
}
