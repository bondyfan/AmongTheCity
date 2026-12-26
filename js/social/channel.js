import { account, onAccountChange, restoreAccount } from '../account.js';
import { SERVER_URL } from '../../server-config.js';

const empty = (uid = null) => ({ uid, connected:false, username:null, emailReady:false, rider:null,
  friends:[], incoming:[], outgoing:[], invite:null, match:null });
const listeners = new Set(), duels = new Set(), pending = new Map();
let state = empty(), socket, generation = 0, seq = 0, timer, heartbeat, timeout, retry = 1000;
let offset, bestRTT = Infinity, lastPose = -Infinity, suspended = false;
export const socialState = () => state;
export const serverNow = () => offset == null ? Date.now() : performance.now() + offset;

function subscribe(set, fn) { set.add(fn); return () => set.delete(fn); }
export const onSocial = fn => subscribe(listeners, fn);
export const onDuel = fn => subscribe(duels, fn);
function emit(set, value) {
  for (const fn of set) {
    try { fn(value); } catch (e) { console.error(e); }
  }
}
function update(next) { state = next; emit(listeners, state); }

function write(frame) {
  if (socket?.readyState !== 1) return false;
  try { socket.send(JSON.stringify(frame)); return true; } catch { return false; }
}

export async function socialAction(action, data = {}) {
  if (!state.connected) throw Error('Nejsi připojený k přátelům.');
  if (pending.size >= 12) throw Error('Počkej na dokončení předchozí akce.');
  const n = ++seq;
  return new Promise((resolve, reject) => {
    const fail = () => { pending.delete(n); reject(Error('Server přátel neodpovídá.')); };
    if (!write({ action, data, n })) return fail();
    pending.set(n, { resolve, reject, timer:setTimeout(fail, 15000) });
  });
}

export function sendPose(id, sample) {
  if (!state.match || state.match.id !== id || !Array.isArray(sample) || sample.length !== 5 ||
      !sample.every(Number.isSafeInteger) || socket?.bufferedAmount > 8192) return;
  const now = performance.now();
  if (now - lastPose < 1000/12) return;
  if (write({ action:'pose', id, sample })) lastPose = now;
}

function ping() {
  write({ action:'ping', stamp:performance.now() });
  if (!timeout) timeout = setTimeout(() => socket?.close(), 45000);
}
function receive(frame, uid) {
  if (frame.type === 'pong') {
    clearTimeout(timeout); timeout = null;
    const end = performance.now(), rtt = end - frame.stamp;
    if (rtt >= 0 && rtt <= bestRTT) {
      bestRTT = rtt;
      offset = frame.now + rtt/2 - end;
    }
  } else if (frame.type === 'state' && frame.state.uid === uid) {
    if (offset == null) offset = frame.now - performance.now();
    retry = 1000;
    update({ ...frame.state, connected:true });
  } else if (frame.type === 'reply') {
    const call = pending.get(frame.n);
    if (!call) return;
    clearTimeout(call.timer);
    pending.delete(frame.n);
    if (frame.error) call.reject(Error(frame.error));
    else call.resolve(frame.value || {});
  } else if (state.match && frame.id === state.match.id &&
             ['go','pose','finish','left'].includes(frame.type)) emit(duels, frame);
}

function reset(uid) {
  generation++;
  clearTimeout(timer); clearTimeout(timeout); clearInterval(heartbeat);
  timeout = null;
  const old = socket, match = state.match;
  socket = null;
  old?.close();
  for (const call of pending.values()) {
    clearTimeout(call.timer);
    call.reject(Error('Spojení bylo ukončeno.'));
  }
  pending.clear();
  offset = null; bestRTT = Infinity;
  if (match) emit(duels, {type:'left', id:match.id, uid:match.uid});
  update(empty(uid));
}

async function connect(uid, rev) {
  const lost = () => {
    if (rev !== generation) return;
    reset(uid);
    const next = generation;
    timer = setTimeout(() => connect(uid, next), retry);
    retry = Math.min(60000, retry * 2);
  };
  try {
    // Use the existing same-origin cookie proxy. No account credential goes
    // into the socket URL or the public game state.
    const res = await fetch('/account/profile', { method:'POST', credentials:'same-origin',
      cache:'no-store', signal:AbortSignal.timeout(10000), headers:{'Content-Type':'application/json'},
      body:JSON.stringify({uid, social:true}) });
    if (generation !== rev) return;
    if ([401,409].includes(res.status)) { await restoreAccount(); return lost(); }
    const { ticket } = await res.json();
    if (generation !== rev) return;
    // The cookie proxy returns an empty profile after another tab logs out.
    if (res.ok && !ticket) { await restoreAccount(); return lost(); }
    if (!res.ok || !ticket) return lost();
    const ws = new WebSocket(SERVER_URL.replace(/^http/, 'ws') + '/social', ['atc-social-v2',ticket]);
    socket = ws;
    timeout = setTimeout(() => ws.close(), 15000);
    ws.onopen = () => {
      if (ws !== socket) return ws.close();
      ping(); heartbeat = setInterval(ping, 25000);
    };
    ws.onmessage = event => {
      if (ws !== socket) return;
      let frame;
      try { frame = JSON.parse(event.data); } catch { return; }
      receive(frame, uid);
    };
    ws.onclose = lost;
  } catch { lost(); }
}

function sync() {
  const uid = account()?.uid || null;
  if (suspended || uid === state.uid) return;
  reset(uid);
  if (uid && SERVER_URL) connect(uid, generation);
}
if (typeof window !== 'undefined' && typeof WebSocket !== 'undefined') {
  onAccountChange(sync);
  window.addEventListener('pagehide', () => { suspended = true; reset(null); });
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  sync();
}
