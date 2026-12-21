import { nowMs } from './worldclock.js';
import { setTrip } from './panel-motion.js';
import { mergeCracks } from './room-changes.js';

// Tile and panel keys come from the manifest and floor plan. These hooks
// apply only to public street buildings, never a private visit scene.
export function shareInteriors(changes,world,clock=nowMs) {
  const sim=world.interiors;
  if (!sim?.windows) return;
  const windows=sim.windows;
  windows.onDamage=(id,key,hits,pos)=>changes.put('window',id+':'+key,hits.map(([x,y])=>[x,y]),
    pos && world.repairs?.stamp(pos));
  changes.register('window',(key,hits)=>/^\d{1,15}:(?:door\d+|[-\d/]+)(?:#[0-3])?$/.test(key) &&
    hits.length>=1 && hits.length<=3 && hits.every(a=>Array.isArray(a) && a.length===2 &&
      a.every(n=>Number.isFinite(n) && Math.abs(n)<100)),(key,hits)=>{
    const [building,part]=key.split(':'),id=Number(building);
    let records=windows.records.get(id);
    if (!records) windows.records.set(id,records=new Map());
    const pane=/^\d+$/.test(part)?Number(part):part;
    const broken=records.get(pane)?.length===3;
    records.set(pane,hits.map(a=>a.slice()));
    if (broken) return;
    const m=sim.models.get(id)??world.stores?.recs?.get(id);
    if (m) windows.restore(m);
  },mergeCracks);

  const ledger=sim.visit.ledger;
  ledger.clock=clock;
  ledger.publish=(house,d,swing=false)=>{
    const s=house.read(d);
    const value=[s.hp,!!s.open,Math.min(s.knocks,65535)];
    if (swing) {
      const t=Math.round(clock()),angle=house.opening(d);
      house.swings.set(d,{t,angle});
      value.push(t,angle);
    }
    const key=house.key+':'+d.id;
    changes.put('fixture',key,value,world.repairs?.timing('fixture',key));
  };
  ledger.lift=(h,c)=>{
    const now=clock();
    const order=[c.at,c.to,c.open,c.selected,Math.round(now),c.gate,!!c.disabled];
    setTrip(h,c,order,now,true);
    h.state[c.id]=c.to??c.at;
    h.save();
    const key=h.key+':'+c.id;
    changes.put('lift',key,order,world.repairs?.timing('lift',key));
  };
  ledger.restoreLifts=h=>{
    for (const c of h.cabs.values()) {
      const order=changes.rows.get('lift|'+h.key+':'+c.id)?.[4];
      if (order) setTrip(h,c,order,clock(),false);
    }
  };
  const home='^-?\\d+\\.\\d{2}/-?\\d+\\.\\d{2}/\\d{1,3}:';
  const fixture=new RegExp(home+'(?:cabV\\d{1,2}|[DL]\\d{1,3}\\.\\d{1,4})$');
  const lift=new RegExp(home+'V\\d{1,2}$');
  function locate(key) {
    const [addr,id]=key.split(':');
    let house;
    for (const m of sim.models.values()) if (m.house?.key===addr) { house=m.house;break; }
    const state=house?.state??ledger.get(addr)??{};
    ledger.set(addr,state);
    return {house,state,id};
  }
  // A knock and its reply are local sounds and gestures. Only the number
  // of attempts and the resulting door position survive a late join.
  ledger.signal=(h,d,cue)=>changes.net.net.sendEvent({type:'panel',key:h.key,id:d.id,cue});
  ledger.hear=ev=>{
    const h=sim.visit.house,peer=changes.net.remotes.get(ev.from);
    if (!peer || !h || h.key!==ev.key || !sim.visit.pos ||
        !['knock','away','busy','welcome'].includes(ev.cue)) return;
    const d=h.floor.doors.find(d=>d.id===ev.id && d.role==='flat');
    if (d && h.read(d).hp===100) h.hear(d,ev.cue,sim.visit.pos,peer);
  };
  const time=t=>Number.isSafeInteger(t) && t>=0 && t<=1e15;
  const fraction=n=>Number.isFinite(n) && n>=0 && n<=1;
  changes.register('fixture',(key,data)=>{
    const [hp,open,knocks=0,t,angle]=data;
    return fixture.test(key) && Number.isFinite(hp) && hp>=0 && hp<=100 &&
      typeof open==='boolean' && Number.isInteger(knocks) && knocks>=0 && knocks<=65535 &&
      (data.length===2 || data.length===3 || (data.length===5 && time(t) && fraction(angle)));
  },(key,[hp,open,knocks,t,angle],replay)=>{
    const {house:h,state,id}=locate(key);
    const old=state[id],changed=open!==!!old?.open;
    const d=h?.floor.doors.find(d=>d.id===id);
    const live=d && sim.visit.house===h && !replay;
    if (d && (!live || !hp)) {
      h.moves.delete(d);
      h.swings.delete(d);
    } else if (live && (changed || t!=null)) {
      h.moves.set(d,angle??h.opening(d));
      h.swings.set(d,{t:t??clock(),angle:h.moves.get(d)});
      if (changed) h.sound(d,open);
    }
    if (d && h.response?.d===d && (hp<100 || open)) h.response=null;
    state[id]={hp:Math.min(hp,old?.hp??100),open,knocks:knocks??old?.knocks??0};
    if (h) { h.refresh();h.relight?.(); }
  },(a,b)=>{
    const next=a.slice();
    next[0]=Math.min(a[0],b[0]);
    if (b.length>=3) next[2]=Math.max(a[2]??0,b[2]);
    return next;
  });
  const floor=n=>Number.isInteger(n) && n>=0 && n<100;
  changes.register('lift',(key,data)=>{
    const [at,to,open,selected,t,gate,disabled]=data;
    const fits=n=>floor(n) && n<Number(key.split(':')[0].split('/')[2]);
    return lift.test(key) && fits(at) && (to===null||fits(to)) && typeof open==='boolean' &&
      (data.length===3 || (data.length===7 && fits(selected) && time(t) &&
        fraction(gate) && typeof disabled==='boolean'));
  },(key,data,replay)=>{
    const {house:h,state,id}=locate(key);
    state[id]=data[1]??data[0];
    if (!h) return;
    for (const cab of h.cabs.values()) if (cab.id===id) {
      setTrip(h,cab,data,clock(),!replay && sim.visit.house===h);
      h.refresh();
    }
  },(a,b)=>!a[6] && b[6] ? b : a);
}
