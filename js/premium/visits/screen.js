import { el } from '../../panel.js';
import { address } from './site.js';

const title = 'Návštěvy';
const label = place => place === 'garage' ? 'Garáž' : 'Doma';
const phases = {
  invited:'Čeká na odpověď', route:'Na cestě', knock:'U dveří',
  loading:'Příprava', opening:'Vstupuje', inside:'Na návštěvě',
};

export function visitScreen(ctx, session, site, rooms) {
  let body, key, revision = 0;
  const screen = {
    title,
    build(parent) { body = parent; key = null; },
    enter() { key = null; },
    leave() { key = null; },
    invalidate() { revision++; },
    refresh() {
      if (!body || ctx.signal.aborted) return;
      session.sync();
      const { room, guest } = session;
      const host = room && room.selfId === room.hostId;
      const here = host ? site.venue() : null;
      const allowed = !!(room?.isHost && here && site.canHost(here));
      const busy = site.busy();
      const ready = guest?.phase === 'route' && site.atDoor(guest);
      const signature = [revision, room?.id, here?.home.id, here?.place, allowed, busy, ready].join('|');
      if (key === signature) return;
      key = signature;

      const focused = body.ownerDocument.activeElement;
      const restore = body.contains(focused) && focused?.dataset?.visit;
      const root = el('div', 'ph-visits');
      root.style.overflowWrap = 'anywhere';
      root.style.display = 'grid';
      root.style.gap = '9px';
      const text = s => root.append(el('p', 'atc-pn-note', s));
      const heading = s => root.append(el('h3', 'ph-history', s));
      const person = (name, status) => {
        const card = el('div', 'ph-notice');
        const copy = el('div');
        copy.append(el('bdi', '', name), el('small', '', status));
        card.append(el('span', 'ph-avatar', Array.from(name)[0]), copy);
        root.append(card);
      };
      function button(name, action, { id = name, main, disabled, personName } = {}) {
        const b = el('button', main ? 'ph-primary' : 'ph-secondary', name);
        b.type = 'button';
        b.disabled = !!disabled;
        if (b.disabled) b.style.opacity = '.6';
        if (personName) b.setAttribute('aria-label', name + ' · ' + personName);
        b.dataset.visit = id;
        b.addEventListener('click', () => {
          // A replacement invite must never inherit an earlier click.
          session.sync();
          if (ctx.signal.aborted || ctx.phone.screen !== screen || !ctx.phone.isOpen ||
              !b.isConnected || signature !== key || room !== session.room || guest !== session.guest) return;
          action();
          if (ctx.phone.screen === screen && ctx.phone.isOpen) screen.refresh();
        });
        root.append(b);
      }
      function worlds() {
        button('Otevřít Světy', () => rooms.openRooms(), { main:!room });
      }

      if (!room) {
        const hero = el('div', 'ph-cover');
        hero.append(el('small', '', 'Pro hosty zdarma'), el('h3', '', 'Večer s přáteli'));
        root.append(hero);
        text('Ve Světech přijmi pozvání do soukromého světa. Až tě hostitel pozve domů nebo do garáže, najdeš pozvánku tady.');
        worlds();
      } else if (host) {
        const friends = room.members.filter(m => m.id !== room.selfId);
        if (!here) text('Vejdi do svého domova nebo garáže a vyber, koho chceš pozvat.');
        else {
          person(here.home.name, label(here.place) + ' · Jen na pozvání');
          text(here.place === 'garage'
            ? 'Pozvaní uvidí adresu a po vstupu vystavená auta včetně SPZ. Auta vybíráš jen ty.'
            : 'Pozvaní po přijetí uvidí adresu a po vstupu zařízení. Fotky a uložené věci zůstanou soukromé.');
          if (!allowed) text('Nová pozvání potřebují aktivní Premium hostitele.');
          if (busy) text('Další hosty můžeš pozvat po skončení aktivity.');
          if (friends.length) heading('Přátelé v soukromém světě');
          for (const { id, name } of friends) {
            const state = session.phase(id);
            person(name, phases[state] || 'Bez pozvání');
            button(state ? state === 'inside' ? 'Ukončit návštěvu' : 'Odvolat pozvání' : 'Pozvat',
              () => state ? session.stop(id) : session.invite(id),
              { id, main:!state, disabled:!state && (!allowed || busy), personName:name });
          }
          if (session.size > 1) button('Ukončit párty pro všechny', () => session.clear());
        }
        if (!friends.length) text('Pozvi do svého světa kamarády. Potom je můžeš pozvat sem.');
        worlds();
      } else {
        const friend = room.members.find(m => m.id === room.hostId);
        person(friend.name, 'Hostitel · ' + (guest ? label(guest.place) : 'Soukromý svět'));
        if (!guest) {
          text('Zatím nemáš pozvánku. Hostitel tě může pozvat, až bude doma nebo v garáži.');
          worlds();
        } else if (guest.phase === 'invited') {
          text((guest.place === 'garage' ? 'Přijdeš na prohlídku garáže?' : 'Přijdeš na návštěvu domů?') +
            ' Vstup je zdarma. Ostatní hosté uvidí tvé jméno a postavu. Odejdeš kdykoli.');
          if (busy) text('Pozvání můžeš přijmout po skončení aktivity.');
          button('Přijmout pozvání', session.accept, { main:true, disabled:busy });
          button('Odmítnout', () => session.stop(friend.id));
        } else {
          if (guest.home) heading(address(guest.home));
          if (guest.phase === 'route') {
            if (guest.place === 'garage') {
              text('Dojdi pěšky ke vchodu a tady potvrď vstup. Auta si můžeš prohlédnout.');
              button('Vstoupit do garáže', () => {
                if (session.arrive()) ctx.phone.close();
              }, { main:ready, disabled:!ready || busy });
            } else text('Vejdi pěšky až za dveře. Zařízení uvidíš po vstupu. Změny může dělat jen hostitel.');
            if (!ready) button('Navigovat ke vchodu', () => {
              if (!site.busy() && guest.navigate()) ctx.phone.close();
              else ctx.hint('Navigaci teď nelze změnit.');
            }, { main:true, disabled:busy });
          } else if (guest.phase === 'inside') {
            text('Návštěvu můžeš ukončit tady nebo vyjít dveřmi. Ve společném světě zůstaneš.');
            heading('Hosté');
            for (const m of session.current()?.guests ?? []) person(m.name, m.id === room.selfId ? 'Ty' : 'Na návštěvě');
          } else text('Čekám na potvrzení vstupu…');
          button(guest.phase === 'inside' ? 'Odejít z návštěvy' : 'Zrušit návštěvu', () => session.stop(friend.id));
        }
      }
      body.replaceChildren(root);
      if (restore) {
        const buttons = [...root.querySelectorAll('button:enabled')];
        (buttons.find(b => b.dataset.visit === restore) ?? buttons[0])?.focus({ preventScroll:true });
      }
    },
  };
  return screen;
}
