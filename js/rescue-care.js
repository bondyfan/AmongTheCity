import { unproject } from './regions.js';
import { hash32 } from './seeded.js';
import { rescueVoice } from './rescue-voices.js';
import { carePose } from './rescue-pose.js';

// The walker ledger holds the original schedule slot after a fall. The
// detached patient is local, but its pid survives the fall on every peer.
// Never publish healing as another strike or reopen the held slot.
function treatment(service,job) {
  const p = job.p;
  if (job.cpr && !(p.dead && job.cpr.revived)) return job.cpr;
  // A ticket can also expire and be reissued for the same fallen body.
  if (p.resuscitation && !p.resuscitation.revived) return job.cpr = p.resuscitation;
  const death = (p.resuscitation?.death ?? 0)+1;
  const shared = service.peds.sharedHealth && Number.isFinite(p.pid);
  const roll = service.rescueRoll?.() ?? (shared
    ? hash32('cpr/'+p.pid+'/'+death)/4294967296 : Math.random());
  const alternate = !!(hash32('voice/'+(p.pid ?? p.x+','+p.z)+'/'+death)&1);
  const revive = roll < .5;
  const female = p.cit?.arch?.sex==='f' || p.arch?.startsWith('f');
  const lines = [
    [0,alternate ? 'chest' : 'start'], [2.85,'head'], [5.55,'count'],
    [8.05,'check'], [10.45,'none'], [12,alternate ? 'go' : 'again'],
    [15.3,'hold'], [19.9,'ask'],
    ...(revive ? [[22.4,alternate ? 'breath' : 'pulse'],[25.25,alternate ? 'hospital' : 'litter']]
      : [[22.4,'still'], [25,alternate || female ? 'service' : 'call'], [29,'dial'],
        [31.9,alternate ? 'pick' : 'hello'], [34.55,'report'], [38.8,'where'],
        [41.3,'send'], [43.95,alternate ? 'received' : 'map'], [47,'thanks']]),
  ];
  return job.cpr = p.resuscitation = { death, roll, revive, lines, elapsed:0, cue:0, revived:false };
}

function stabilize(p) {
  // Keep the original body, loot flags and ticket until the hospital transfer.
  // A released walker can get up again if the dispatch is cancelled.
  Object.assign(p,{ dead:false, state:'down', hp:35, deadT:0, downT:6, hitCd:1,
    speed:0, vx:0, vy:0, vz:0, avx:0, avz:0, y:0, hurtS:0, fall:null,
    fallDelay:0, bounced:false, prone:false, brawl:false, by:null, cause:null });
}

function location(crew) {
  const {x,z} = crew.p, y = crew.ground(x,z);
  const {lat,lon} = unproject(x,z);
  return {x,y,z,lat,lon,label:'GPS  '+lat.toFixed(5)+', '+lon.toFixed(5)};
}

export function emergencyCare(crew,dt) {
  const { p, u:{job} } = crew;
  const care = treatment(crew.service,job);
  const t = care.elapsed += dt;
  // Two bouts with a real break for the pulse check. The second bout
  // continues the original attempt, with no second draw.
  const first = t>=1.55 && t<8.05, second = t>=13.3 && t<19.9;
  care.stage = first ? 'compress' : second ? 'retry' : t<1.55 ? 'prepare'
    : t<22.4 ? 'check' : care.revive ? 'recovery'
    : t<29 ? 'discuss' : t<31.9 ? 'dial' : 'call';
  if (care.revive && t>=22.4 && !care.revived) {
    stabilize(p);
    care.revived = true;
  }
  if (!care.revive && t>=41.3) {
    const sent = care.call;
    if (!sent || sent.x!==p.x || sent.z!==p.z) care.call = location(crew);
    job.funeralCall = care.call;
    if (t>=46.75) job.funeralCall.acknowledged = true;
  }
  while (care.lines[care.cue+1]?.[0]<=t) care.cue++;
  const [at,key] = care.lines[care.cue];
  rescueVoice(crew,key,t-at,key==='send' ? job.funeralCall.label : null);
  const end = care.revive ? 29 : 49.2;
  const pump = first ? t-1.55 : second ? t-13.3 : 0;
  const pulse = .5-.5*Math.cos(2*Math.PI*1.83*pump);
  carePose(crew,care,pulse,end);
  if (t<end) return;
  care.done = true;
  if (care.revived) crew.go('fetch','Pacient dýchá. Připravují nosítka.');
  else {
    job.funeralCall.completed = true;
    job.confirmed = true;
    crew.go('return','Úmrtí potvrzeno. Pohřební služba převzala polohu.');
  }
}
