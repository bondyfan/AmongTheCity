import { validId, LIMIT } from '../../server-city/races/course.js';
import { sample } from './timing.js';
import { liveStream } from './duel-stream.js';
import { INTRO_MS } from './start-timing.js';

const DRIFT=5000, LATE_GO=300;
// serverNow estimates the midpoint of a ping. Reserve one physics step
// on BOTH grids for asymmetric delivery, including the audible GO cue.
const START_MARGIN=50;
const LOST='Spojení s protivníkem bylo přerušeno.';
const SYNC='Jízdy se časově rozešly.';

// One invitation, one pair of authenticated riders, one attempt. Network
// events can change the duel, never the driving clock, player or saved trace.
export function liveDuel(match,channel) {
  const {id,uid:other,name}=match;
  const {socialState,serverNow,socialAction,onDuel,onSocial,sendPose}=channel;
  const {uid:self,rider}=socialState();
  const remote=liveStream(name);
  const created=serverNow();
  let ready=false,goAt,started=false,closed=false,reason='',lastSent=-Infinity;
  let mine,theirs,finishMs,submitted,finishedAt,lostAt,lastPacket;
  const offDuel=onDuel(receive);
  const offState=onSocial(check);
  check(socialState());

  function matches(s) {
    return !!self && !!other && self!==other && s.connected && s.uid===self && s.rider===rider && s.match?.id===id &&
      s.match.uid===other && s.match.role===match.role;
  }
  function check(s) {
    if (closed) return;
    if (matches(s)) { lostAt=null; return; }
    // A final state update and the two finish receipts can be adjacent.
    if (submitted && !s.match && s.connected && s.uid===self) lostAt ??= serverNow();
    else close(LOST);
  }
  function close(message='',leave=true) {
    if (closed) return;
    closed=true;
    reason=message;
    offDuel();
    offState();
    if (leave && matches(socialState())) socialAction('leave',{id}).catch(()=>{});
  }
  function receive(event) {
    if (closed || event.id!==id) return;
    if (event.type==='left' && (event.uid===other || event.uid===self)) {
      close('Soupeř opustil duel.',false);
      return;
    }
    if (!ready) return;
    if (event.type==='go' && goAt==null) {
      const lead=event.goAt-serverNow();
      if (!Number.isSafeInteger(event.goAt) || lead<3200 || lead>40000) return close('Společný start nedorazil včas.');
      goAt=event.goAt+START_MARGIN;
      return;
    }
    if (goAt==null) return;
    if (event.type==='pose' && !theirs && (!event.uid || event.uid===other)) {
      const now=serverNow(), before=remote.latest;
      if (now>=goAt && event.sample?.[0]<=now-goAt+500) remote.push(event.sample);
      if (before!==remote.latest) lastPacket=now;
      return;
    }
    if (event.type!=='finish' || !started || !validId(event.runId) ||
        !Number.isSafeInteger(event.ms) || event.ms<60000 || event.ms>LIMIT) return;
    if (event.uid===other && !theirs) theirs=event.ms;
    if (event.uid===self && submitted===event.runId && finishMs===event.ms) mine=event.ms;
    if (mine && theirs) close('',false);
  }
  function prepare() {
    if (ready || closed) return;
    ready=true;
    socialAction('ready',{id,leadMs:INTRO_MS+3500}).catch(()=>{
      if (!started && goAt==null) close('Společný start se nepodařilo potvrdit.');
    });
  }
  function tick() {
    if (closed) return;
    const now=serverNow();
    if (!started) {
      if (goAt!=null && now-goAt>LATE_GO) return close('Společný start už proběhl.');
      if (goAt==null && now-created>90000) return close('Vypršel čas na přípravu obou jezdců.');
      return;
    }
    if (lostAt!=null && now-lostAt>1500) return close(LOST);
    if (finishedAt!=null && !mine && now-finishedAt>25000) return close('Potvrzení času nedorazilo.');
    if (!theirs && now-(lastPacket ?? goAt)>15000) close(LOST);
    if (!theirs && now-goAt>LIMIT+30000) close('Vypršel čas na dojezd soupeře.');
  }
  function start(car) {
    tick();
    if (closed || started || goAt==null || serverNow()<goAt || !matches(socialState())) return false;
    started=true;
    drive(car,0);
    return true;
  }
  function drive(car,ms) {
    if (!started || closed || finishMs!=null) return;
    const now=serverNow();
    if (Math.abs(now-goAt-ms)>DRIFT || (!theirs && remote.latest!=null && remote.latest-ms>DRIFT)) return close(SYNC);
    if (now-lastSent>=1000/12 && matches(socialState())) {
      lastSent=now;
      sendPose(id,sample(car,ms));
    }
  }
  function finish(ms) {
    if (closed || !started || finishMs!=null) return;
    finishMs=ms;
    finishedAt=serverNow();
    return ({runId})=>{
      if (closed || submitted || !matches(socialState())) return;
      if (!validId(runId)) return close('Uložená jízda nemá potvrzení.');
      submitted=runId;
      socialAction('finish',{id,ms,runId}).catch(()=>{
        if (!mine) close('Čas je uložený, duel se nepodařilo potvrdit.');
      });
    };
  }
  return {
    prepare,start,drive,finish,tick,close,name,
    // Arrival time is only a liveness check. Positions use the two race clocks.
    opponent:ms=>started && !closed && !theirs && serverNow()-lastPacket<1800 ? remote.at(ms) : null,
    get remaining(){return goAt==null ? null : goAt-serverNow();},
    get ready(){return ready;},
    get closed(){return closed;},
    get reason(){return reason;},
    get mine(){return mine;},
    get theirs(){return theirs;},
  };
}
