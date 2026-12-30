import { el } from '../../panel.js';
import { offerPremium } from '../offers.js';
import { dances, gestures, marks, palettes, defaultClub, duration, lounges } from './model.js';

const note = text => el('p', '', text);
const label = text => el('h3', '', text);
const clock = ms => {
  const t = Math.ceil(Math.max(0, ms) / 1000);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};

function crest(club, caption) {
  const card = el('div', 'cl-crest');
  const [ink, accent] = palettes[club.colors];
  card.style.setProperty('--cl-ink', ink);
  card.style.setProperty('--cl-accent', accent);
  const mark = el('span', '', marks[club.mark][0]);
  mark.setAttribute('aria-label', marks[club.mark][1]);
  const text = el('div');
  text.append(el('small', '', caption), el('strong', '', club.name || 'Tvůj klub'));
  card.append(mark, text);
  return card;
}

function select(title, values, current, onChange) {
  const field = el('label', '', title);
  const input = el('select');
  for (const [value, name] of values) {
    const option = el('option', '', name);
    option.value = value;
    option.selected = value === current;
    input.append(option);
  }
  input.addEventListener('change', () => onChange(values[input.selectedIndex][0]));
  field.append(input);
  return field;
}

function editCard(box, draft, button, save, back) {
  const preview = el('div');
  const update = () => preview.replaceChildren(crest(draft, 'Náhled'));
  const name = el('label', '', 'Název klubu');
  const input = el('input');
  input.type = 'text';
  input.placeholder = 'Např. Noční linka';
  input.maxLength = 24;
  input.value = draft.name;
  input.addEventListener('input', () => { draft.name = input.value; update(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commit.click(); }
  });
  name.append(input);
  const choices = el('div', 'cl-choices');
  function choose(items, key, title) {
    const row = el('div', 'cl-row');
    for (const [i, item] of items.entries()) {
      const btn = button(key === 'mark' ? item[0] : '', () => {
        draft[key] = i;
        for (const other of row.children) other.setAttribute('aria-pressed', String(other === btn));
        update();
      }, 'cl-sample');
      btn.title = item.at(-1);
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(draft[key] === i));
      if (key === 'colors') btn.style.background = 'linear-gradient(125deg,' + item[0] + ' 50%,' + item[1] + ' 50%)';
      row.append(btn);
    }
    choices.append(label(title), row);
  }
  choose(marks, 'mark', 'Znak');
  choose(palettes, 'colors', 'Barvy');
  const commit = button('Uložit klub', save, 'ph-primary');
  const styles = dances.map((name, i) => [i, name]);
  update();
  box.append(preview, name, choices, label('Společný program'),
    select('Přivítání', gestures, draft.gesture, v => { draft.gesture = v; }),
    select('První tanec', styles, draft.dance, v => { draft.dance = v; }),
    select('Druhý tanec', styles, draft.finale, v => { draft.finale = v; }),
    note('Na závěr všichni zvednou pěst do rytmu a zamávají.'), commit, button('Zpět', back));
}

export function clubScreen({ ctx, session, motion, rooms, valid, available, canDance, now, store, premiumStatus }) {
  let body, box, message, timer, key, draft, saved, page, problem;
  const screen = {
    title: 'Kluby',
    build(root) {
      body = root;
      box = el('div', 'cl-app');
      // Keep typing, numbers and game shortcuts inside the app. The phone
      // itself owns its Tab loop and the shared panel handles Escape.
      box.addEventListener('keydown', e => {
        if (e.key !== 'Tab' && e.key !== 'Escape') e.stopPropagation();
      });
      message = el('div', 'cl-message');
      message.setAttribute('role', 'status');
      body.append(box, message);
      enter();
    },
    enter,
    refresh,
    leave() { key = null; },
  };

  function enter() {
    saved = valid() ? store.read() : {};
    draft = null;
    go('home');
  }

  function go(next) {
    page = next;
    problem = '';
    key = null;
    body.scrollTop = 0;
  }

  function button(text, fn, cls = 'cl-btn') {
    const btn = el('button', cls, text);
    btn.type = 'button';
    const current = session.booking;
    btn.addEventListener('click', () => {
      if (!valid() || !ctx.phone.isOpen || ctx.phone.screen !== screen || !box.contains(btn)) return;
      if (current !== session.sync()) { refresh(); return; }
      problem = '';
      const error = fn(btn);
      if (typeof error === 'string') problem = error;
      if (ctx.phone.screen === screen && ctx.phone.isOpen) refresh();
    });
    return btn;
  }

  function locked(btn, run) {
    if (ctx.isBusy()) return 'Dokonči současnou činnost.';
    const status = premiumStatus();
    if (!status.ready) return 'Ověření Premium teď není dostupné.';
    if (!status.active) {
      void offerPremium('clubs', { source: 'clubs', anchor: btn });
      return;
    }
    return run();
  }

  function navigate(place) {
    if (!available() || !ctx.worldMap?.setWaypoint) return 'Navigace je dostupná ve volné hře v Česku.';
    ctx.worldMap.setWaypoint(place.door.x, place.door.z);
    ctx.phone.close();
    ctx.hint('Navigace k vchodu · ' + place.title);
  }

  function venues(reserve) {
    for (const [id, place] of Object.entries(lounges)) {
      const card = el('section', 'cl-venue');
      card.append(el('strong', '', place.title + ' · ' + place.area), note(place.directions));
      if (reserve) card.append(button('Zamluvit na 30 minut', btn => locked(btn, () => {
        const current = store.read();
        if (current.error || current.raw !== saved.raw) return 'Uložený klub se změnil. Otevři Kluby znovu.';
        const error = session.reserve(saved.club, id);
        if (!error) go('home');
        return error;
      }), 'ph-primary'));
      card.append(button('Navigovat ke vchodu', () => navigate(place)));
      box.append(card);
    }
  }

  function openRooms() {
    if (ctx.isBusy()) return 'Světy otevři ve volné hře.';
    if (rooms.openRooms() === false) return 'Soukromé světy teď nelze otevřít.';
  }

  function home(status, room) {
    const club = saved.club;
    const suffix = status.active ? '' : ' · Premium';
    box.append(crest(club ?? defaultClub, club ? 'Můj klub' : 'Kluby hráčů'));
    if (saved.error) box.append(note(saved.error));
    if (club && status.active && (!room || room.isHost)) {
      box.append(button('Rezervovat salonek', () => go('book'), 'ph-primary'));
    }
    if (!saved.error) box.append(button((club ? 'Upravit klub a program' : 'Založit klub') + suffix,
      btn => locked(btn, () => { draft = { ...(club ?? defaultClub) }; go('edit'); })));
    box.append(button('Gesta a tanečky' + suffix, btn => locked(btn, () => go('moves'))));
    if (club && !status.active) box.append(note('Klub máš dál uložený. Po obnovení Premium můžeš znovu pořádat večery.'));
    box.append(label('S přáteli'), note(room
      ? room.isHost ? 'Zamluv salonek a vyber hosty ze svého světa.' : 'Pozvánku od hostitele uvidíš tady. Účast je zdarma.'
      : 'Sejděte se v soukromém světě. Hostitel může do salonku pozvat i hráče bez Premium.'),
      button(room ? 'Zobrazit svět' : 'Otevřít Světy', openRooms),
      label('Kam dnes večer?'), note('Vstup i tanec na parketu jsou zdarma. Na místě stačí použít běžnou akci.'));
    venues(false);
  }

  function booking(b, room, status) {
    const lounge = lounges[b.venue];
    const host = b.role === 'host', attached = session.attending;
    const hostName = room?.members.find(m => m.id === room.hostId)?.name;
    const banner = host ? 'Moje rezervace' : (attached ? 'Host · ' : 'Pozvání od ') + hostName;
    timer = el('small', 'cl-time');
    box.append(crest(b.club, banner), label(lounge.title + ' · ' + lounge.area), timer, note(lounge.directions));
    if (!attached) {
      box.append(note('Vstup i program jsou zdarma. Na místo dorazíš po vlastní ose. Tanec potvrdíš až v salonku.'));
      if (b.role === 'invite') box.append(button('Přijmout pozvání', session.accept, 'ph-primary'));
      else box.append(note('Čekám na potvrzení hostitele…'));
      box.append(button('Odmítnout', session.leave));
      return;
    }
    const here = canDance(lounge);
    const list = [gestures.find(([id]) => id === b.club.gesture)[1], dances[b.club.dance],
      dances[b.club.finale], dances[6], 'Zamávat'];
    box.append(label('Program · ' + Math.round(duration(lounge) / 1000) + ' s'), note(list.join(' › ')));
    if (b.run) {
      if (b.run.dancing) box.append(button('Přestat tančit', session.stopDance));
      else box.append(note('Program už běží. Další kolo můžeš tančit s ostatními.'));
    } else {
      if (!here) box.append(button('Navigovat ke vchodu', () => navigate(lounge)));
      if (host) {
        if (status.active && (!room || room.isHost)) {
          box.append(button('Spustit program', () => {
            const error = session.start();
            if (error) return error;
            ctx.phone.close();
            ctx.hint('Program začíná. Pohybem přestaneš tančit.');
          }, 'ph-primary'));
        } else box.append(note('Na další program potřebuje hostitel aktivní Premium.'));
      } else {
        box.append(button(b.ready ? 'Zrušit připravenost' : 'Chci tančit s ostatními', () => {
          const error = session.ready();
          if (!error && b.ready) { ctx.phone.close(); ctx.hint('Čekáš na začátek. Pohybem účast zrušíš.'); }
          return error;
        }, 'ph-primary'));
      }
      box.append(note(here ? 'Pohybem tanec přerušíš.' : 'Pro tanec se zastav u označených boxů s volnýma rukama.'));
      if (status.active && !b.ready) box.append(button('Gesta a tanečky', () => go('moves')));
    }
    if (host && room) {
      box.append(label('Hosté ze světa'));
      if (room.members.length === 1) box.append(note('Až se přátelé připojí ke světu, můžeš je tady pozvat.'));
      for (const m of room.members) {
        if (m.id === room.selfId) continue;
        const g = session.guests.get(m.id);
        const row = el('div', 'cl-person');
        row.append(el('span', '', m.name));
        if (g?.status === 'ready') row.append(el('strong', '', 'Připraveno'));
        else if (g?.status === 'guest') row.append(el('span', '', 'Přijato'));
        else if (!b.run && status.active && room.isHost) row.append(button(g ? 'Pozvat znovu' : 'Pozvat', () => {
          const error = session.invite(m.id);
          if (!error) problem = 'Pozvánka odeslána · ' + m.name;
          return error;
        }));
        box.append(row);
      }
      box.append(button('Otevřít Světy', openRooms));
    } else if (host) box.append(note('Sólo rezervace. Pro večer s přáteli nejdřív založ soukromý svět.'));
    box.append(button(host ? 'Ukončit rezervaci' : 'Odejít z programu', session.leave, 'ph-secondary'));
  }

  function refresh() {
    if (!valid()) { ctx.phone.close(); return; }
    const b = session.sync(), room = session.room, status = premiumStatus();
    // Keep an unfinished name and keyboard focus while the room roster changes.
    const fingerprint = page === 'edit' && !b ? page : JSON.stringify([page, b?.id, b?.role, b?.ready, b?.run?.time,
      b?.run?.dancing, status.active, room?.id, room?.isHost, room?.members, [...session.guests],
      b && canDance(lounges[b.venue])]);
    if (fingerprint !== key) {
      const focus = document.activeElement;
      const previous = box.contains(focus) && focus.tagName === 'BUTTON' && focus.textContent;
      const scroll = body.scrollTop;
      timer = null;
      key = fingerprint;
      box.replaceChildren();
      if (b && (page !== 'moves' || !session.attending || b.run || b.ready || !status.active)) {
        if (page === 'moves') page = 'home';
        booking(b, room, status);
      } else if (page === 'edit') {
        editCard(box, draft, button, btn => locked(btn, () => {
          const result = store.save(draft, saved.raw);
          if (result.error) return result.error;
          saved = result;
          go('home');
        }), () => go('home'));
      } else if (page === 'moves') {
        const play = (btn, gesture, dance) => locked(btn, () => {
          const error = motion.play(gesture, dance);
          if (!error) ctx.phone.close();
          return error;
        });
        box.append(button(b ? 'Zpět do salonku' : 'Zpět do klubu', () => go('home')),
          note('Zastav se pěšky. Krokem pohyb ukončíš.'), label('Gesta'));
        for (const [id, name] of gestures) box.append(button(name, btn => play(btn, id)));
        box.append(label('Tance'));
        dances.forEach((name, i) => box.append(button(name, btn => play(btn, null, i))));
      } else if (page === 'book') {
        box.append(button('Zpět do klubu', () => go('home')), label('Vyber salonek'));
        if (!room) box.append(note('Hraješ sólo. Pro společný večer nejdřív založ soukromý svět.'), button('Otevřít Světy', openRooms));
        box.append(note('Rezervace začíná hned. Platí jen v tomto světě a skončí i při jeho opuštění.'));
        venues(true);
      } else home(status, room);
      if (previous) {
        const next = [...box.querySelectorAll('button')].find(btn => btn.textContent === previous);
        (next ?? ctx.phone.panel.card).focus({ preventScroll: true });
      }
      body.scrollTop = scroll;
    }
    if (timer) timer.textContent = b.run ? 'Konec programu za ' + clock(b.run.end - now()) :
      'Rezervace · zbývá ' + clock(b.until - now());
    if (message.textContent !== problem) message.textContent = problem;
  }

  return screen;
}
