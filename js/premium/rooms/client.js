import { MAX_FRAME, PATH, PROTOCOL, bytes, readRoom } from './protocol.js';

const errors = {
  ended: 'Hostitel ukončil svět. Pokračuješ ve volné hře.',
  removed: 'Přístup skončil. Pokračuješ ve volné hře.',
  unavailable: 'Pozvánka už neplatí nebo se změnilo přátelství.',
  invalid: 'Zkontroluj nastavení světa.',
  full: 'Všechna místa jsou obsazená nebo rezervovaná.',
  limit: 'Příliš mnoho akcí. Zkus to za chvíli.',
  premium: 'Server nepotvrdil Premium hostitele.',
  region: 'Nejdřív se přesuň do regionu hostitele.',
  busy: 'Nejdřív dokonči současnou aktivitu.',
  login: 'Přihlas se v nabídce Účet.',
  offline: 'Soukromé světy se připravují. Testovací server není dostupný.',
  account: 'Ověř přihlášení a zavři Světy v ostatních kartách.',
  lost: 'Spojení se světem skončilo. Pokračuješ ve volné hře.',
  public: 'Soukromý svět otevřeš ve volné hře mimo veřejný server.',
  mode: 'Použij volnou hru s realistickými pravidly.',
};
const blank = () => ({ room: null, inbox: [], waiting: [], contacts: [], ready: false,
  note: '', retry: false, pending: false });
export function connectLocal() {
  const url = new URL(PATH, location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url, PROTOCOL);
}

// One client per installed world. The UI can disappear while peers keep
// playing. Closing the lobby before joining cancels its pending request.
export function createClient(ctx, { bus, premium, open, connect, street, local, relaxed, changed }) {
  let socket, timeout, pulse, deadline, pending, sequence = 0, visible = false, disposed = false;
  let display, uid, profile, region;
  const state = blank();
  const link = bus.bind({ open, peer: id => display?.peer(id), send: packet => !!state.room && write(packet) });
  function available() {
    if (ctx.net || !ctx.career.isFreePlay() || ctx.career.multiplayerKey()) return 'public';
    if (!ctx.account()?.uid || !ctx.profileKey()) return 'login';
    if (relaxed) return 'mode';
    if (!local) return 'offline';
    return '';
  }
  function current() {
    return !disposed && !ctx.signal.aborted && !ctx.net && ctx.graphicsApi === 'webgpu' &&
      profile && profile === ctx.profileKey() && uid === ctx.account()?.uid && region === ctx.regionId();
  }
  function block(code) {
    state.note = errors[code] || errors.unavailable;
    changed();
    return false;
  }
  function write(packet) {
    if (!current() || !state.ready || socket?.readyState !== 1 || socket.bufferedAmount > 65536) return false;
    try {
      const data = JSON.stringify(packet);
      if (bytes(data) > MAX_FRAME) return false;
      socket.send(data);
      return true;
    } catch { return false; }
  }
  function cancel() {
    clearTimeout(deadline);
    pending = null;
    state.pending = false;
  }
  function leave() {
    display?.dispose();
    display = null;
    state.room = null;
    link.publish(null);
  }
  function disconnect(code) {
    const active = !!state.room, previous = socket;
    socket = null;
    clearTimeout(timeout);
    clearInterval(pulse);
    cancel();
    try { previous?.close(); } catch {}
    leave();
    Object.assign(state, blank(), { note: errors[code] ?? '', retry: !!code && !available() });
    if (active && code && !disposed && !visible) ctx.hint(state.note);
    changed();
  }
  function update(m) {
    if (m.uid !== uid || !Array.isArray(m.inbox) || !Array.isArray(m.waiting) || !Array.isArray(m.contacts))
      return disconnect('account');
    clearTimeout(timeout);
    const previous = state.room;
    const room = readRoom(m.room);
    if (m.room !== null && (!room || room.region !== region)) return disconnect('region');
    if (room && !previous) {
      if (!['create', 'join'].includes(pending?.type) || ctx.isBusy()) return disconnect('busy');
      display = street(ctx, room, write, m.now);
    } else if (room) {
      if (previous.id !== room.id || previous.selfId !== room.selfId || previous.hostId !== room.hostId)
        return disconnect('lost');
      display.sync(room, m.now);
    } else if (previous) {
      leave();
      if (!visible) { ctx.hint(errors[m.reason] ?? errors.ended); return disconnect(); }
    }
    Object.assign(state, { room, ready: true, inbox: m.inbox, waiting: m.waiting, contacts: m.contacts });
    if (m.reason) state.note = errors[m.reason] ?? '';
    if (room) link.publish(room);
    changed();
  }
  function receive(m) {
    if (m.type === 'view') return update(m);
    if (m.type === 'reply' && pending && pending.seq === m.seq) {
      cancel();
      if (m.error) return block(m.error);
      changed();
      return;
    }
    if (!state.room || m.roomId !== state.room.id) return;
    if (m.type === 'motion') display.receive(m);
    else if (m.type === 'message') link.receive(m);
  }
  function show() {
    if (disposed) return;
    visible = true;
    if (socket) return;
    const blocked = available();
    if (blocked) return block(blocked);
    state.retry = false;
    state.note = 'Ověřuji účet a přátele…';
    uid = ctx.account().uid;
    profile = ctx.profileKey();
    region = ctx.regionId();
    let ws;
    try { ws = socket = connect(); } catch { return disconnect('offline'); }
    let last = Date.now();
    timeout = setTimeout(() => disconnect('offline'), 10000);
    pulse = setInterval(() => {
      if (Date.now() - last > 65000 || !write({ type: 'ping' })) disconnect(state.room ? 'lost' : 'offline');
    }, 20000);
    ws.onmessage = event => {
      if (socket !== ws) return;
      if (!current()) return disconnect('account');
      last = Date.now();
      if (!state.ready) state.note = '';
      try { receive(JSON.parse(event.data)); } catch { disconnect(state.room ? 'lost' : 'offline'); }
    };
    ws.onclose = e => {
      if (socket === ws) disconnect(state.room ? 'lost' : e.code === 4001 ? 'account' : 'offline');
    };
    changed();
  }
  function action(type, payload = {}) {
    if (pending || !state.ready || !current()) return false;
    if (['create', 'settings', 'invite', 'join'].includes(type)) {
      if (ctx.isBusy()) return block('busy');
      if (type !== 'join' && !premium()) return block('premium');
    }
    if (['settings', 'invite'].includes(type) && !state.room?.isHost) return false;
    const frame = { ...payload, type, seq: ++sequence, roomId: state.room?.id, region };
    if (!write(frame)) return block('offline');
    state.note = '';
    pending = { type, seq: frame.seq };
    state.pending = true;
    deadline = setTimeout(() => disconnect(state.room ? 'lost' : 'offline'), 15000);
    changed();
    return true;
  }
  return {
    state, action, show,
    locate(id) {
      if (!display || !current() || ctx.isBusy()) return block('busy');
      state.note = display.locate(id);
      changed();
    },
    hide() { visible = false; if (!state.room) disconnect(); },
    accountChanged() { if (socket && !current()) disconnect('account'); },
    close: () => disconnect(),
    step(dt) {
      if (!display) return;
      if (!current()) return disconnect();
      display.step(dt);
    },
    dispose() {
      disposed = true;
      disconnect();
      link.dispose();
    },
  };
}
