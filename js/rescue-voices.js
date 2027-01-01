import { audioGraph, cachedSound, gainAt, panAt, warmSounds } from './audio.js';
import { getSettings } from './settings.js';

// Czech voices by Seed Audio 1.5 via Segmind. The funeral service has a telephone filter.
// Speaker, offset and length in ms. The caller holds the remote voice as well.
export const RESCUE_BANK = 'v/rescue-cz';
export const LINES = {
  start:    [0,    0,2360,'Nedýchá. Začínám masáž.'],
  chest:    [0, 2460,2550,'Bez reakce. Jdu na hrudník.'],
  count:    [0, 5110,2250,'Raz, dva, tři, čtyři.'],
  again:    [0, 7460,1890,'Zkusíme to ještě jednou.'],
  go:       [0, 9450,2180,'Ještě jednou. Tak pojď!'],
  ask:      [0,11730,2120,'Tak co? Máš tam něco?'],
  litter:   [0,13950,2740,'Dobrý. Přivezeme nosítka.'],
  hospital: [0,16790,2600,'Výborně! Jedeme do nemocnice.'],
  call:     [0,19490,3650,'No tak už je tuhej. Tak zavolej pohřebáka.'],
  service:  [0,23240,3400,'Už to nepůjde. Zavolej pohřební službu.'],
  head:     [1,26740,2410,'Hlídám hlavu. Pokračuj.'],
  check:    [1,29250,2110,'Počkej, zkontroluju tep.'],
  hold:     [1,31460,2160,'No tak, vydržte!'],
  pulse:    [1,33720,2550,'Mám puls! Už dýchá.'],
  breath:   [1,36370,2550,'Počkej, tep je zpátky!'],
  none:     [1,39020, 830,'Nic.'],
  still:    [1,39950,2220,'Nic. Ani teď?'],
  dial:     [1,42270,1680,'Jo, volám.'],
  report:   [1,44050,3910,'Dobrý den, tady záchranka. Máme tu jedno úmrtí.'],
  send:     [1,48060,2220,'Posílám vám přesnou polohu.'],
  thanks:   [1,50380, 960,'Děkuju.'],
  hello:    [2,51440,2340,'Pohřební služba, prosím?'],
  where:    [2,53880,2130,'Rozumím. Kam máme přijet?'],
  map:      [2,56110,2730,'Už to vidím na mapě. Vyjíždíme.'],
  pick:     [2,58940,2330,'Dobrý den, pohřební služba.'],
  received: [2,61370,2250,'Polohu máme. Jsme na cestě.'],
};
const names = ['Záchranář','Záchranářka','Pohřební služba'];
const range = 32;
let current;

export function warmRescue() {
  if (getSettings().chatVoice !== false) warmSounds([RESCUE_BANK],true);
}

export function stopVoice(crew) {
  if (current?.crew !== crew) return;
  current.caption?.remove();
  current.source?.stop();
  current = null;
}

// One foreground conversation even when two tickets are within earshot.
// Use the game clock as the cursor. A late fetch never queues a stale line.
export function rescueVoice(crew, key, elapsed, label) {
  const [speaker,start,ms,line] = LINES[key];
  const actor = crew.actors[Math.min(1,speaker)];
  const { x,z } = actor;
  const settings = getSettings(), graph = audioGraph();
  const volume = gainAt(speaker===2 ? .72 : 1.05,x,z,range);
  if (current && current.crew !== crew) {
    if (performance.now() - current.last < 600 && gainAt(1,current.x,current.z,range)>0) return;
    stopVoice(current.crew);
  }
  if (current?.key !== key) stopVoice(crew);
  if (!volume || settings.chatter === false || elapsed >= Math.max(1.3,ms/1000+.1)) {
    stopVoice(crew);
    return;
  }
  const cue = current ??= { crew, key, x,z };
  cue.last = performance.now();
  if (cue.caption && settings.chatBubbles === false) {
    cue.caption.remove();
    cue.caption = null;
  }
  if (!cue.caption && settings.chatBubbles !== false && globalThis.document?.body) {
    const el = cue.caption = document.createElement('div');
    el.style.cssText = 'position:fixed;left:50%;bottom:21%;transform:translateX(-50%);z-index:10;'+
      'width:max-content;max-width:84vw;text-align:center;pointer-events:none;color:white;'+
      'background:#0b1524dd;border-radius:8px;padding:7px 13px;font:600 clamp(14px,1.3vw,19px)/1.4 system-ui';
    const who = document.createElement('strong');
    who.style.color = ['#89ddff','#ffc893','#e1d6ff'][speaker];
    who.textContent = names[speaker] + '  ';
    el.append(who,line);
    if (label) el.append(document.createElement('br'),label);
    document.body.append(el);
  }
  if (speaker!==2 && elapsed<ms/1000) {
    let opening = .38+.26*Math.sin(29*elapsed);
    if (cue.meter) {
      cue.meter.getFloatTimeDomainData(cue.samples);
      let sum = 0;
      for (const v of cue.samples) sum += v*v;
      opening = Math.min(1,Math.sqrt(sum/cue.samples.length)*5);
    }
    actor.body.mouth?.(opening);
  }
  if (!graph || settings.chatVoice === false) {
    cue.source?.stop();
    cue.source = cue.meter = null;
    return;
  }
  const { ctx,exterior } = graph;
  if (!cue.source && elapsed<ms/1000-.2) {
    const buffer = cachedSound(RESCUE_BANK);
    if (!buffer) return;
    const source = cue.source = ctx.createBufferSource();
    const gain = cue.gain = ctx.createGain();
    const pan = cue.pan = ctx.createStereoPanner();
    gain.gain.value = volume;
    pan.pan.value = panAt(x,z)*.82;
    source.buffer = buffer;
    const meter = speaker!==2 ? ctx.createAnalyser() : null;
    if (meter) {
      meter.fftSize = 256;
      cue.samples = new Float32Array(meter.fftSize);
      cue.meter = meter;
      source.connect(meter).connect(gain);
    } else source.connect(gain);
    gain.connect(pan).connect(exterior);
    source.onended = () => { source.disconnect(); meter?.disconnect(); gain.disconnect(); pan.disconnect(); };
    // A replacement may pick up the exchange in the middle of a sentence.
    const skip = elapsed>.12 ? elapsed : 0;
    source.start(0,start/1000+skip,ms/1000-skip);
  } else if (cue.source) {
    cue.gain.gain.setTargetAtTime(volume,ctx.currentTime,.05);
    cue.pan.pan.setTargetAtTime(panAt(x,z)*.82,ctx.currentTime,.05);
  }
}
