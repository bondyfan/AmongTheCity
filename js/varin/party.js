import { entry } from '../characters/cast.js';
import { decodeLook, validLook } from '../characters/appearance.js';
import { inDoorway } from './site.js';

// The Worker supplies the appearance in street state. Never trust a sex flag
// in a visitor message, a nickname or a default chosen for an unknown look.
export function male(code) {
  const look = decodeLook(code);
  if (!look || validLook(code) !== code) return false;
  return [look.head,look.body].every(id=>{
    const item = entry(id);
    return item?.sex === 'm' && (item.kind === 'adult' || item.creator === true)
      && !['child','teen'].includes(item.kind);
  });
}

const token = s => typeof s === 'string' && /^[a-z0-9-]{8,50}$/i.test(s);
const validPose = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
  && Math.abs(p[0]) < 450 && p[1] > -300 && p[1] < 550 && Math.abs(p[2]) < 100;
const controls = ['pause','resume','speed','mode0','mode1','mode2'];
const rates = [1,.5,1.5];
export function playhead(sync, now) {
  return (sync.pos + (sync.pause ? 0 : Math.max(0,now-sync.at)*sync.rate/1000)) % 5.3;
}
function elapsed(v, now) {
  return v.elapsed+(v.pause ? 0 : Math.max(0,now-v.at)/1000);
}
function validSync(v, now) {
  return v && Number.isSafeInteger(v.seq) && v.seq >= 0 && typeof v.pause === 'boolean'
    && rates.includes(v.rate) && [0,1,2].includes(v.mode)
    && Number.isFinite(v.elapsed) && v.elapsed>=0 && v.elapsed<86400
    && Number.isFinite(v.at) && v.at <= now+2000 && v.at > now-86400000
    && Number.isFinite(v.pos) && v.pos >= 0 && v.pos < 5.3;
}

// Each entry has a new return address. Only a neutral discovery ping reaches
// another person at the door. All other packets require two opted-in visits.
// Party messages are always addressed to one live uid, never broadcast.
export function createParty({net, suite, look, now, id = ()=>crypto.randomUUID()}) {
  const members = new Map(), here = id(), canPair = male(look);
  let link = null, nextPing = 0, nextPose = 0, nextBeat = 0, lastPose = '', disposed = false;
  let notice = '', until = 0;
  function nearby(uid) {
    const peer = net.remotes.get(uid);
    return net.online && peer?.state && inDoorway(peer.state) && !peer.state.veh ? peer : null;
  }
  function send(uid, op, data={}, dest=members.get(uid)?.ticket) {
    if (!net.online || !uid || uid===net.uid || (op!=='hi' && !dest)) return;
    net.net.sendEvent({type:'local-party', op, src:here, dst:dest, ...data},uid);
  }
  function tell(message) { notice=message; until=now()+4000; }
  function eligible(uid) {
    return canPair && male(nearby(uid)?.state.ap) && !!members.get(uid)?.pose;
  }
  function stop(message='Společná hra skončila.', signal=true) {
    if (!link) return;
    if (signal) send(link.uid,'end',{key:link.key});
    link=null;
    nextPose=0;
    tell(message);
  }
  function remove(uid) {
    if (link?.uid===uid) stop('Druhý hráč odešel.',false);
    members.delete(uid);
  }
  function invite(uid) {
    if (link || !eligible(uid)) return;
    link={uid,key:id(),status:'sent',host:true,deadline:now()+25000};
    send(uid,'ask',{key:link.key});
  }
  function accept() {
    if (link?.status!=='asked' || !eligible(link.uid) || now()>=link.deadline) return;
    link.status='waiting';
    link.deadline=now()+6000;
    send(link.uid,'yes',{key:link.key});
  }
  function beat() {
    send(link.uid,'beat',{key:link.key,sync:link.sync});
    nextBeat=now()+950;
  }
  function playing(sync) {
    link.sync=sync;
    link.status='playing';
    link.deadline=now()+6000;
    for (const uid of members.keys()) if (uid!==link.uid) send(uid,'gone');
    nextBeat=0;
  }
  // The inviter orders commands from both players. The clock comes from the
  // same server as traffic. A low frame rate cannot slow the other screen.
  function control(cmd) {
    if (link?.status!=='playing' || !controls.includes(cmd)) return;
    if (!link.host) return send(link.uid,'control',{key:link.key,cmd});
    const v=link.sync, at=now();
    const next={...v,seq:v.seq+1,at,elapsed:elapsed(v,at),pos:playhead(v,at)};
    if (cmd==='speed') next.rate=rates[(rates.indexOf(v.rate)+1)%3];
    else if (cmd.startsWith('mode')) next.mode=Number(cmd[4]);
    else next.pause=cmd==='pause';
    link.sync=next;
    beat();
  }
  function receive(m) {
    if (disposed || !net.online || m?.type!=='local-party' || !token(m.src)) return;
    const uid=m.from, peer=nearby(uid), t=now();
    if (!peer || uid===net.uid || (link?.sync && uid!==link.uid)) return;
    if (m.op==='hi') {
      if (!link?.sync) send(uid,'room',{suite},m.src);
      return;
    }
    if (m.dst!==here) return;
    let member=members.get(uid);
    if (m.op==='room' && m.suite===suite && !link?.sync) {
      if (member && member.ticket!==m.src) { remove(uid); member=null; }
      if (!member) {
        members.set(uid,{ticket:m.src,seen:t,name:peer.name,pose:null});
        nextPose=0;
        send(uid,'room',{suite});
      }
      return;
    }
    if (!member || m.src!==member.ticket) return;
    if (m.op==='gone') return remove(uid);
    if (m.op==='pose' && validPose(m.p) && !link?.sync) {
      member.seen=t; member.pose=m.p; member.name=peer.name;
      return;
    }
    if (!token(m.key) || !eligible(uid)) return;
    if (m.op==='ask') {
      if (link) return send(uid,'end',{key:m.key});
      link={uid,key:m.key,status:'asked',host:false,deadline:t+23000};
      return;
    }
    if (!link || link.uid!==uid || link.key!==m.key || t>=link.deadline) return;
    if (m.op==='end') return stop(link.sync?'Druhý hráč ukončil hru.':'Pozvánka byla zrušena.',false);
    if (m.op==='yes' && link.status==='sent') {
      playing({seq:0,pos:0,elapsed:0,at:t+550,pause:false,rate:1,mode:1});
      beat();
    } else if (m.op==='beat' && !link.host && ['waiting','playing'].includes(link.status) && validSync(m.sync,t)) {
      if (!link.sync) playing(m.sync);
      if (m.sync.seq >= link.sync.seq) link.sync=m.sync;
      link.deadline=t+6000;
      send(uid,'ack',{key:link.key});
    } else if (link.host && link.sync) {
      if (m.op==='ack') link.deadline=t+6000;
      if (m.op==='control') control(m.cmd);
    }
  }
  function tick(pose) {
    const t=now();
    if (link && (t>=link.deadline || !eligible(link.uid))) stop('Spojení nebo pozvánka vypršely.');
    for (const [uid,m] of members) {
      if (!nearby(uid) || (t-m.seen>5500 && !(link?.uid===uid && link.sync))) remove(uid);
    }
    if (link?.sync) {
      if (link.host && t>=nextBeat) beat();
      return;
    }
    if (t>=nextPing) {
      for (const uid of net.remotes.keys()) if (nearby(uid) && !members.has(uid)) send(uid,'hi');
      nextPing=t+1250;
    }
    if (t<nextPose) return;
    const p=[Math.round(pose.x),Math.round(pose.z),Math.round((pose.heading%(2*Math.PI))*100)/100];
    const hash=p.join();
    if (hash===lastPose && t<nextPose+750 && nextPose) return;
    for (const uid of members.keys()) send(uid,'pose',{p});
    lastPose=hash; nextPose=t+160;
  }
  function dispose() {
    stop();
    for (const uid of members.keys()) send(uid,'gone');
    members.clear();
    disposed=true;
  }
  return {members,canPair,eligible,invite,accept,stop,control,tick,receive,dispose,
    get elapsed(){return link?.sync ? elapsed(link.sync,now()) : 0},
    get link(){return link},get notice(){return now()<until?notice:''}};
}
