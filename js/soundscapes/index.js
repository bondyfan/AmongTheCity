import { ambientLevel, audioGraph, cachedSound, cityAmbience, releaseScape, speakingNow, warmSounds } from '../audio.js';
import { MOBILE } from '../mobile.js';
import { regionId } from '../regions.js';
import { worldPhase } from '../worldclock.js';
import { habitat, ecology, stream } from './habitat.js';
import { venue } from './venues.js';
import { Voices } from './voices.js';

const birds = ['tit','blackbird','finch'];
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
    this.reply = null;
    this.group = null;
    this.land = null;
    this.detail = t+delay(3,8);
    this.call = t+delay(1.7,5);
    this.insect = t+delay(1,4);
  }

  nature(ear,beds,climate,hour,t,flocks) {
    const land = this.land, k = ecology(climate,hour,worldPhase(512),ear.x,ear.z);
    if (land.grass>.015 && !climate.bare) beds.push({id:'grass',name:'meadow',
      gain:2.55*Math.sqrt(land.grass)*k.grass,hz:13000,rate:.98});
    if (land.trees>.015) beds.push({id:'trees',name:'canopy',
      gain:1.04*Math.sqrt(land.trees)*k.trees,hz:climate.bare?3800:13200});
    const river = this.water;
    if (river) beds.push({id:'water',name:'brook',point:river,width:.77,
      gain:1.78*river.gain*(1-.37*climate.snow),hz:river.hz,rate:river.rate});

    const flushed = flocks?._soundT>0 && flocks._t-flocks._soundT<4;
    const songs = k.birds>.08 && !flushed && flocks?.enabled!==false && flocks?.density!==0 &&
      land.trees>.09 && ['cz','be-liege'].includes(regionId());
    ear.songs = songs;
    ear.insects = k.insects>.15 && land.grass>.1;
    if (!songs) {
      this.reply = null;
      this.call = Math.max(this.call,t+1.5);
    } else {
      this.nextBird ??= choose(birds);
      lookup(this.nextBird);
      if (t>=this.call) {
        const options = land.wood.filter(p=>audible(p,ear) && (!this.reply || dist(p,this.reply)>11));
        const point = choose(options);
        const name = this.nextBird;
        const answer = !this.reply && point && Math.random()<.54;
        this.reply = answer ? point : null;
        this.call = t+(answer ? delay(2.9,5.4) : delay(6,15)/k.birds);
        this.nextBird = choose(birds.filter(b=>b!==name));
        if (point) return {name,point,range:40,local:false,hz:14800,
          gain:(name==='tit' ? .69 : .36)*delay(.72,1.12)*Math.sqrt(k.birds)};
      }
    }
    if (ear.insects) {
      lookup('cricket');
      if (t>=this.insect) {
        const point = choose(land.field.filter(p=>dist(p,ear)<12));
        this.insect = t+delay(12,26);
        if (point) return {name:'cricket',gain:2.1*k.insects,range:17,point,
          local:false,hz:15500,rate:delay(.9,1.1)};
      }
    } else this.insect = Math.max(this.insect,t+.85);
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

  update(world,pos,y,dir,settings,climate,hour,onFoot,booth=false) {
    const graph = audioGraph();
    if (!graph || !ambientLevel() || settings.volume===0 || document.hidden) {
      this.stop();
      return;
    }
    this.voices ??= new Voices(graph,MOBILE?4:6,lookup);
    const t = graph.ctx.currentTime, {x,z} = pos;
    const last = this.ear;
    const jump = !last || dist(last,pos)>30 || Math.abs(y-last.y)>8;
    if (!jump && t<this.next) return;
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
      this.water = stream(world,x,y,z);
      event = this.nature(ear,beds,climate,hour,t,world.birds);
    }
    this.voices.mix(ear,beds,event,duck);
    if (MOBILE && t>=(this.trimAt??0)) {
      trimCache(this.voices);
      this.trimAt = t+5;
    }
  }
}

export const soundscapes = new Soundscapes();
