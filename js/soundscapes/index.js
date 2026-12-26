import { ambientLevel, audioGraph, cachedSound, cityAmbience, releaseScape, speakingNow, warmSounds } from '../audio.js';
import { MOBILE } from '../mobile.js';
import { regionId } from '../regions.js';
import { worldPhase } from '../worldclock.js';
import { habitat, stream } from './habitat.js';
import { Nature } from './nature.js';
import { PondVoices } from './pond.js';
import { venue } from './venues.js';
import { Voices } from './voices.js';

const choose = a => a[Math.floor(Math.random()*a.length)];
const delay = (a,b) => a+(b-a)*Math.random();
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const audible = (p,ear) => dist(p,ear)<19 && dist(p,ear)>3;
const used = new Map();

function lookup(name) {
  if (MOBILE) used.set(name,performance.now());
  const key = 'scapes/'+name;
  const buffer = cachedSound(key);
  if (buffer===undefined) warmSounds([key]);
  return buffer;
}

function trimCache(voices) {
  const now = performance.now();
  for (const v of voices.live) used.set(v.spec.name,now);
  for (const [name,last] of used) {
    if (now-last<30000) continue;
    releaseScape(name);
    used.delete(name);
  }
}

// Only the current environment runs. Timers use the AudioContext
// clock, so a suspended tab cannot accumulate a backlog of calls.
export class Soundscapes {
  stop() {
    this.voices?.stop();
    this.ear = null;
    cityAmbience(0,.05);
  }

  reset(t) {
    this.voices?.stop();
    this.nature = new Nature(t);
    this.pondVoices = new PondVoices(t);
    this.group = null;
    this.land = null;
    this.detail = t+delay(3,8);
  }

  people(ear,beds,place,t,booth,allowVoices) {
    const {gain,people,hz,crowd,detail} = place;
    const main = gain*(booth ? .27 : 1);
    if (allowVoices) {
      const room = {name:crowd,local:true,hz:booth?950:hz};
      beds.push({...room,id:'room',gain:main*.93});
      // A second perspective drifts against the diffuse bed. It follows
      // a real group rather than the camera or the centre of the plan.
      if (!MOBILE && people.length>=4 && !booth) {
        const previous = people.find(p=>p.id===this.group);
        const p = previous && dist(previous,ear)<7 ? previous :
          people.reduce((a,b)=>dist(a,ear)<dist(b,ear)?a:b);
        this.group = p.id;
        beds.push({...room,id:'group',point:p,width:.57,rate:1.09,
          gain:main*.63*Math.min(1,6/Math.max(1,dist(p,ear)))});
      }
    }
    if (!detail || booth || gain<.18) {
      this.detail = t+delay(2,6);
      return;
    }
    lookup(detail);
    if (t>=this.detail) {
      const options = people.filter(p=>audible(p,ear) && (detail!=='steps' || p.walking));
      const point = choose(options.filter(p=>p.drink)) ?? choose(options);
      this.detail = t+delay(11,26);
      if (point) return {name:detail,gain:gain*(detail==='steps' ? .66 : .24),local:true,
        hz:7900,range:25,point,rate:delay(.91,1.09)};
    }
  }

  update(world,pos,y,dir,settings,climate,hour,onFoot,booth=false,pond) {
    const graph = audioGraph();
    if (!graph || !ambientLevel() || settings.volume===0 || document.hidden) {
      this.stop();
      return;
    }
    this.voices ??= new Voices(graph,MOBILE?4:6,lookup);
    const t = graph.ctx.currentTime, {x,z} = pos;
    const last = this.ear;
    const jump = !last || dist(last,pos)>30 || Math.abs(y-last.y)>8;
    if (!jump && !pond?.rise && t<this.next) return;
    this.next = t+(MOBILE ? .105 : .066);
    if (jump) this.reset(t);
    const length = Math.hypot(dir.x,dir.z)||1;
    const ear = this.ear = {x,y,z,fx:dir.x/length,fz:dir.z/length};
    if (!this.land || t>=this.survey || dist(pos,this.origin)>4) {
      this.origin = {x,z};
      this.survey = t+.65;
      this.land = habitat(world.city.chunkIndex,x,z);
    }
    const place = onFoot && venue(world,x,y,z);
    const beds = [];
    let event;
    ear.social = !!place;
    const duck = ambientLevel()*(speakingNow() ? .36 : 1);
    cityAmbience(this.land.city*(booth ? .22 : 1)*(speakingNow() ? .64 : 1),jump ? .055 : .34);
    if (place) {
      ear.kind = place.kind;
      event = this.people(ear,beds,place,t,booth,settings.chatter!==false && settings.chatVoice!==false);
    } else if (!booth) {
      const river = stream(world,x,y,z);
      if (river) beds.push({id:'water',name:'brook',point:river,width:.77,
        gain:1.78*river.gain*(1-.37*climate.snow),hz:river.hz,rate:river.rate});
      // On a mixed bank keep the second canopy layer out of the way
      // of the point sources. The global voice limit still applies.
      event = this.nature.mix(ear,beds,this.land,climate,hour,worldPhase(512),t,
        world.birds,regionId(),MOBILE || !!pond?.sites,lookup);
      event = this.pondVoices.mix(ear,this.land,climate,hour,t,pond,lookup) ?? event;
      if (ear.rises && pond.wait<3 && !pond.rise && this.voices.live.size>=this.voices.limit-1)
        event=null;
    }
    this.voices.mix(ear,beds,event,duck);
    if (MOBILE && t>=(this.trimAt??0)) {
      trimCache(this.voices);
      this.trimAt = t+5;
    }
  }
}

export const soundscapes = new Soundscapes();
