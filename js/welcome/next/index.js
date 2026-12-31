import { el, makePanel } from '../../panel.js';
import { Vector3 } from 'three';
import { MOBILE } from '../../mobile.js';
import { chooseRace } from '../../race/panels.js';
import { organizerOffer } from '../../race/organizer-offer.js';
import { offerLine } from '../../race/organizer-speech.js';
import { stopSpeech, warmSpeech } from '../kuba/speech.js';
import { choices, destinations, metres } from './choices.js';
import { departure } from './departure.js';
import { passenger } from '../kuba/passenger.js';
import { STATION_HOST } from '../station-meet.js';
import { stationMeet } from './meet.js';
import { organizerMission, trainPending } from '../organizer-bet.js';
import '../../race/organizer-offer.css';
import './next.css';

function button(name, action, cls='atc-btn') {
  const b = el('button',cls,name);
  b.type = 'button';
  b.addEventListener('click',action);
  return b;
}

export function mount(ctx) {
  const meet = stationMeet(ctx), walk = departure(ctx,passenger);
  const plan = choices(ctx,()=>meet.host?.group.position);
  const point = new Vector3();
  const tag = el('div','wn-organizer','Pořadatel');
  tag.hidden = true;
  const strip = el('div','wn-strip panel');
  const summary = el('span','wn-summary');
  const title = el('strong'), detail = el('small');
  const main = button('',open), dismiss = button('Zavřít',decline,'atc-btn ghost');
  summary.append(title,detail);
  strip.append(summary,main,dismiss);
  strip.hidden = true;
  document.body.append(strip,tag);
  let mode, panel, picker, disposed = false;

  function decline() {
    if (!ctx.active || disposed) return;
    if (mode==='story') ctx.dismissStory();
    else plan.dismiss();
    strip.hidden = true;
  }
  function open() {
    if (!ctx.active || disposed || strip.hidden) return;
    if (mode==='story') return ctx.beginStory();
    if (trainPending(ctx.state)) return;
    if (mode==='race') {
      ctx.worldMap?.setWaypoint(STATION_HOST.x,STATION_HOST.z);
      return;
    }
    if (mode === 'city') city();
    else if (mode === 'meet' && plan.nearby()) race();
  }
  function dialog(heading) {
    panel ??= makePanel({narrow:true});
    panel.card.classList.add('wn-card');
    panel.setTitle(heading);
    panel.body.replaceChildren();
    panel.card.setAttribute('aria-label',heading);
    strip.hidden = true;
    panel.open();
    return panel.body;
  }
  function start(choice) {
    if (!plan.start(choice)) return false;
    stopSpeech();
    return true;
  }
  function race() {
    strip.hidden = tag.hidden = true;
    picker = organizerOffer({
      mission:organizerMission(ctx.state), money:ctx.wallet.money, start,
      otherRaces() { picker = chooseRace(null,start,race); },
    });
  }
  function city() {
    const map = ctx.worldMap;
    if (!map?.setWaypoint) return;
    plan.dismiss();
    const body = dialog('Kam v Pardubicích?');
    body.append(el('p','atc-pn-note','Vyber si cíl pro navigaci, nebo prostě vyraz.'));
    for (const [label,caption,target] of destinations(ctx)) {
      const b = button('',()=>{
        map.setWaypoint(target.x,target.z);
        panel.close();
      },'wn-place');
      const copy = el('span');
      copy.append(el('strong','',label),el('small','',caption));
      const m = metres(ctx.player.pos,target);
      const distance = m < 1000 ? Math.round(m)+' m' : (m/1000).toFixed(1).replace('.',',')+' km';
      b.append(copy,el('span','',distance+' ↗'));
      body.append(b);
    }
    body.append(button('Pokračovat po svém',()=>panel.close(),'atc-btn ghost'));
    body.querySelector('button').focus();
  }
  function present(kind,offer) {
    if (offer) {
      const { n, name, gap, ready, hint, action, who } = offer;
      if (mode!=='story') {
        mode = 'story';
        strip.classList.add('wn-next');
        strip.classList.remove('wn-meet');
        dismiss.textContent='Později';
      }
      if (strip.hidden) strip.hidden = false;
      const heading = n==='garage' ? name : 'Mise '+n+' · '+name;
      const text = ready ? who+' · '+(MOBILE?'Akce':'E') : hint+' · '+Math.ceil(gap)+' m';
      if (title.textContent!==heading) title.textContent=heading;
      if (detail.textContent!==text) detail.textContent=text;
      if (main.textContent!==action) main.textContent=action;
      if (main.hidden===ready) main.hidden=!ready;
      if (dismiss.hidden!==ready) dismiss.hidden=ready;
      return;
    }
    if (kind==='train' || kind==='return') kind=null;
    if (strip.hidden !== !kind) strip.hidden = !kind;
    if (!kind) { mode = null; return; }
    const life = kind === 'city';
    const near = kind === 'meet';
    const approach = kind==='race';
    const use = near && !MOBILE && plan.use();
    if (mode !== kind) {
      mode = kind;
      if (near) warmSpeech(offerLine(organizerMission(ctx.state),ctx.wallet.money()));
      strip.classList.toggle('wn-meet',near);
      strip.classList.toggle('wn-next',approach);
      main.hidden=false;
      title.textContent = life ? 'Pardubice' : ctx.phase === 'station' ? 'Mise 3 · Závod na Dubinu' : 'Na Dubinu!';
      main.textContent = life ? 'Tipy na cestu' : 'Oslovit';
      dismiss.textContent = approach ? 'Později' : 'Zavřít';
      if (approach) {
        title.textContent = 'Mise 3 · Závod na Dubinu';
        main.textContent = 'K pořadateli';
      }
      dismiss.hidden = near;
    }
    if (approach) {
      const driving = ctx.game.car || ctx.player.inCar;
      const text = driving ? 'Vystup a oslov pořadatele u aut' : 'Dojdi k pořadateli u aut';
      if (detail.textContent!==text) detail.textContent=text;
      return;
    }
    const text = life ? 'Kam dál?' : use ? 'Pořadatel · E' : 'Pořadatel';
    const hint = ctx.input.locked && !use ? ' · Esc pro myš' : '';
    if (detail.textContent !== text+hint) detail.textContent = text+hint;
  }
  return {
    get stationBody() { return walk.body; },
    takePassenger:walk.take,
    update(dt) {
      if (disposed) return;
      walk.update(dt);
      meet.update(dt,plan.distance());
      if (picker?.isOpen && !plan.nearby()) picker.close();
      if (!picker?.isOpen) picker = null;
      else picker.refreshBalance?.();
      const offer = ctx.storyOffer?.();
      const kind = offer && (offer.ready || !plan.nearby()) ? null : plan.update(dt);
      present(kind,kind==='meet' ? null : offer);
    },
    afterCamera() {
      const train = trainPending(ctx.state);
      const offer = mode==='story' && ctx.storyOffer?.();
      const host = train ? null : meet.host;
      let visible = false;
      if ((offer || (host && plan.distance()<52)) && ctx.active && !ctx.worldMap?.open) {
        const label = offer ? offer.who : 'Pořadatel';
        if (tag.textContent!==label) {
          tag.textContent=label;
          tag.classList.toggle('wn-kuba',!!offer && offer.who.startsWith('Kuba'));
        }
        if (offer) {
          const {x,y,z} = offer.at;
          point.set(x,(y ?? ctx.world.walkY(x,z))+2.15,z);
        } else {
          point.copy(host.group.position);
          point.y += host.headTop+.38;
        }
        ctx.camera.updateMatrixWorld();
        point.project(ctx.camera);
        if (Math.abs(point.z)<1 && Math.abs(point.x)<.96 && Math.abs(point.y)<.96) {
          visible = true;
          tag.style.transform = 'translate('+Math.round((1+point.x)*innerWidth/2)+'px,'+
            Math.round((1-point.y)*innerHeight/2)+'px) translate(-50%,-100%)';
        }
      }
      if (tag.hidden === visible) tag.hidden = !visible;
    },
    use() {
      if (disposed || picker?.isOpen || panel?.isOpen || trainPending(ctx.state) || !plan.use()) return false;
      race();
      return true;
    },
    dispose() {
      disposed = true;
      picker?.close();
      stopSpeech();
      panel?.close();
      panel?.root.remove();
      strip.remove();
      tag.remove();
      walk.dispose();
      meet.dispose();
    },
  };
}
