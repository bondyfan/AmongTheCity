import { ecology } from './habitat.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const between = (lo,hi) => lo+(hi-lo)*Math.random();
const pick = list => list[Math.floor(Math.random()*list.length)];

// Cut on the pauses of the existing recordings, in source seconds.
// Don't replay the same complete phrase for every call of a species.
const calls = {
  blackbird: {gain:.78, phrases:[[.08,2.4],[.08,.94],[.91,2.25]]},
  tit:       {gain:1.28,phrases:[[.27,2.02],[.27,1.14],[.86,2.01]]},
  finch:     {gain:.68, phrases:[[.04,2.12],[.04,1.14],[.79,2.08]]},
};
const species = Object.keys(calls);

export function perch(points,ear,previous,far) {
  const available = points.filter(p=>{
    const d = distance(p,ear);
    return d>3 && d<29 && (!previous || distance(p,previous)>11);
  });
  const preferred = available.filter(p=>(distance(p,ear)>14)===far);
  return pick(preferred.length ? preferred : available);
}

// The two winds have different spectra and different recorded levels.
// A second, slower canopy sits under the strong swell in the first one.
// Let the open field replace it as the listener leaves the trees.
function wind(beds,land,k,bare,compact) {
  const field = Math.sqrt(land.grass), wood = Math.sqrt(land.trees);
  if (land.trees>.004) beds.push({id:'trees',name:'canopy',
    gain:2.55*wood*k.trees,rate:.94+.09*k.gust,hz:bare?3500:6200+7000*k.gust});
  if (land.grass>.004) beds.push({id:'grass',name:'meadow',
    gain:6.4*field*k.grass,rate:.93+.12*k.gust,hz:bare?2900:7000+7200*k.gust});
  if (land.trees>.14 && !bare && !compact) beds.push({id:'boughs',name:'canopy',
    gain:1.85*land.trees*k.trees*(1.2-.45*k.gust),rate:.67,hz:5200});
  if (land.grass>.035 && k.insects>.04) beds.push({id:'chorus',name:'cricket',
    gain:2.05*field*k.insects*k.activity,hz:8400,rate:.78});
}

export class Nature {
  constructor(t) {
    this.call = t+between(.7,2.6);
    this.insect = t+between(.6,2.2);
    this.rustle = t+between(2,6);
    this.phrases = {};
  }

  song(ear,land,k,t) {
    const point = perch(land.wood,ear,this.previous,this.far);
    if (!point) {
      this.previous = null;
      this.reply = false;
      this.call = t+between(.9,2);
      return;
    }
    const name = this.nextBird, call = calls[name];
    const phrase = pick(call.phrases.filter(p=>p!==this.phrases[name]));
    this.phrases[name] = phrase;
    this.previous = point;
    this.far = distance(ear,point)<=14;
    this.reply = !this.reply && Math.random()<.57*k.activity;
    this.call = t+(this.reply ? between(1.4,2.8) : between(3.2,6.6)/(Math.sqrt(k.birds)*k.activity));
    this.nextBird = pick(species.filter(b=>b!==name));
    return {name,point,offset:phrase[0],span:phrase[1]-phrase[0],fade:.045,
      range:54,ref:13,hz:14500,air:340,rate:between(.91,1.09),
      gain:call.gain*between(.84,1.13)*Math.sqrt(k.birds)*Math.min(1,Math.sqrt(land.trees*2))};
  }

  mix(ear,beds,land,climate,hour,phase,t,flocks,region,compact,lookup) {
    const k = ecology(climate,hour,phase,ear.x,ear.z);
    const flushed = flocks?._soundT>0 && flocks._t-flocks._soundT<4;
    ear.songs = k.birds>.055 && !flushed && flocks?.enabled!==false && flocks?.density!==0 &&
      land.trees>.05 && (region==='cz' || region==='be-liege');
    ear.insects = k.insects>.12 && land.grass>.08;
    ear.leaves = land.trees>.12 && !climate.bare && climate.rain<.6 && k.trees>.07;
    wind(beds,land,k,climate.bare,compact);

    if (!ear.songs) {
      this.previous = null;
      this.reply = false;
      this.call = Math.max(this.call,t+1.5);
    } else {
      this.nextBird ??= pick(species);
      lookup(this.nextBird);
      if (t>=this.call) return this.song(ear,land,k,t);
    }

    if (!ear.insects) this.insect = Math.max(this.insect,t+.75);
    else if (t>=this.insect) {
      const near = land.field.filter(p=>distance(ear,p)<15 && p!==this.lastInsect);
      const point = pick(near) ?? pick(land.field.filter(p=>distance(ear,p)<15));
      this.insect = t+between(3.1,7.8)/k.activity;
      if (point) {
        this.lastInsect = point;
        return {name:'cricket',point,gate:'insects',range:28,hz:15400,
          gain:between(3.5,5.6)*k.insects*Math.sqrt(land.grass),rate:between(.97,1.25),
          offset:between(.55,2),span:between(1.7,3.8),fade:between(.32,.68)};
      }
    }

    if (!ear.leaves) this.rustle = Math.max(this.rustle,t+2);
    else if (t>=this.rustle) {
      const point = pick(land.wood.filter(p=>distance(ear,p)<13));
      this.rustle = t+between(5,13)/(k.gust+.5);
      if (point) return {name:'canopy',point,gate:'leaves',range:24,hz:14500,
        gain:between(2.2,3.7)*k.trees*Math.sqrt(land.trees),rate:between(1.14,1.43),
        offset:between(6.7,9.3),span:between(.75,2.2),fade:.23};
    }
  }
}
