import { el } from '../../panel.js';
import { carLabel } from '../../vehicles.js';
import { offerPremium } from '../offers.js';
import { distance } from './safety.js';
import { nearestAirport, TYPES } from './hangar.js';

const range = d => d < 1000 ? Math.round(d) + ' m' : (d/1000).toFixed(1).replace('.',',') + ' km';
const button = (fn, primary = false) => {
  const b = el('button', primary ? 'ph-primary' : 'ph-secondary');
  b.type = 'button';
  b.addEventListener('click', () => fn(b));
  return b;
};

export function report(ctx, result) {
  if (!result.ok) return ctx.hint(result.message);
  const v = result.vehicle;
  const title = TYPES[v.spawnKind] ?? carLabel(v.kind);
  ctx.hint(title + ' čeká ' + range(distance(ctx.player.pos,v)) + ' od tebe.');
}

export function deliveryScreen(ctx, service) {
  let notice, carText, call, locate, fieldText, route, choices;
  let carId, airport;
  const open = () => !ctx.signal.aborted && ctx.phone.isOpen && ctx.phone.screen === screen;
  const fromHere = v => range(distance(ctx.player.pos, v));

  function navigate(target) {
    if (!open()) return;
    if (!target || ctx.isBusy() || !ctx.profileKey()) {
      notice.textContent = 'Navigaci teď nelze změnit.';
      return;
    }
    ctx.worldMap.setWaypoint(target.x,target.z);
    ctx.phone.close();
    ctx.hint('Cíl je na mapě · ' + fromHere(target));
  }
  function run(kind, anchor) {
    if (!open()) return;
    const result = service.request(kind, kind === 'car' ? carId : airport?.code);
    if (result.locked) {
      const source = kind === 'gripen' ? 'plane' : kind;
      void offerPremium('delivery', {source,anchor});
    }
    if (!result.ok) {
      notice.textContent = result.message;
      notice.scrollIntoView({block:'nearest'});
      return;
    }
    const goal = ctx.worldMap.waypoint;
    if (!ctx.worldMap.followUid && (!goal || (kind !== 'car' && distance(goal,airport) < 1)))
      ctx.worldMap.setWaypoint(result.vehicle.x,result.vehicle.z);
    ctx.phone.close();
    report(ctx,result);
  }

  const screen = {
    title:'Přistavení',
    build(body) {
      this.lastReason = null;
      notice = el('p','ph-result');
      notice.setAttribute('role','status');
      carText = el('p','ph-result');
      call = button(b => run('car',b),true);
      locate = button(() => {
        const c = service.car();
        navigate(c?.fleetId === carId ? c : null);
      });
      body.append(notice, el('h3','ph-history','Aktivní auto'), carText, call, locate);
      fieldText = el('p','ph-result');
      route = button(() => navigate(airport));
      body.append(el('h3','ph-history','Můj hangár'), fieldText, route);
      choices = Object.keys(TYPES).map(kind => {
        const text = el('p','ph-result');
        const take = button(b => run(kind,b), true);
        const find = button(() => navigate(service.aircraft(kind)?.vehicle));
        body.append(el('h3','ph-history',TYPES[kind]),text,take,find);
        return { kind, text, take, find };
      });
      body.append(el('p','ph-result','Běžná jízda i létání s veřejnými stroji zůstávají zdarma.'));
    },
    enter() { this.lastReason = null; },
    refresh() {
      const {active,ready} = service.status();
      const suffix = active ? '' : ' · Premium';
      const car = service.car();
      const reason = service.blocked() || (!ready ? 'Premium teď nelze ověřit. Navigace zůstává dostupná.' : '');
      carId = car?.fleetId;
      carText.textContent = car ? carLabel(car.kind) + ' · ' + fromHere(car) +
        ' · Přijede k nejbližšímu volnému stání.' : 'Vlastní vůz vyber v aplikaci Moje auta.';
      call.textContent = 'Přivolat auto' + suffix;
      call.disabled = !carId || !ready || !!reason;
      locate.hidden = !carId;
      locate.textContent = 'Najít auto na mapě';
      airport = nearestAirport(ctx);
      const near = airport && distance(ctx.player.pos,airport) <= 45;
      fieldText.textContent = airport ?
        'Letiště ' + airport.name + ' · ' + fromHere(airport) +
        (near ? ' · Jsi na místě.' : ' · Vyzvednutí pěšky do 45 m od cíle.') :
        'Výdejní místa jsou na letištích v Pardubicích a Praze.';
      route.hidden = !airport;
      route.textContent = 'Navigovat na výdejní místo';
      for (const {kind,text,take,find} of choices) {
        const entry = service.aircraft(kind);
        const v = entry?.vehicle;
        text.textContent = !entry ? 'Registr není dostupný.' : v ? 'Na mapě · ' + fromHere(v) :
          entry.owned ? (active ? 'V hangáru' : 'Uloženo i bez Premium') + ' · ' + entry.base :
          'První převzetí je v ceně Premium.';
        take.textContent = (entry?.owned ? 'Vyzvednout' : 'Získat a vyzvednout') + suffix;
        take.setAttribute('aria-label', TYPES[kind] + ' · ' + take.textContent);
        take.disabled = !near || !entry || !ready || !!reason;
        find.hidden = !v;
        find.textContent = 'Najít na mapě';
        find.setAttribute('aria-label', 'Najít na mapě · ' + TYPES[kind]);
      }
      if (reason !== this.lastReason) {
        notice.textContent = reason;
        this.lastReason = reason;
      }
    },
  };
  return screen;
}
