import { MOBILE, markStart } from '../mobile.js';

// Only report memory pressure when the runtime explicitly says so. A lost
// device or a page that reappears in the menu does not tell us why it stopped.
export function startProblem(error, gpu = false) {
  const type = error?.name || error?.constructor?.name;
  if (type === 'GPUOutOfMemoryError' || /out of memory|allocation failed/i.test(error?.message))
    return 'Prohlížeč nemá dost paměti. Zavři ostatní karty a zkus to znovu.';
  if (gpu && type === 'NotSupportedError')
    return 'WebGPU není dostupné. Zkontroluj aktualizace prohlížeče a připojení přes HTTPS.';
  if (gpu) return 'WebGPU přestalo odpovídat nebo se nespustilo.';
  return 'Hru se nepodařilo spustit.';
}

function offerReload(host, message) {
  const bar = host.document.createElement('div');
  bar.className = 'mobile-start-help';
  bar.setAttribute('role', 'status');
  const text = host.document.createElement('span');
  text.textContent = message;
  const retry = host.document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Obnovit stránku';
  retry.onclick = () => host.location.reload();
  bar.append(text, retry);
  host.document.body.append(bar);
  return () => bar.remove();
}

// Only watch active loading, never time spent choosing a character, looking
// at the menu or away from the tab. A slow load may still complete normally.
// The browser and the SDL host both use the queue tracked by WorldRenderer.
export class FirstFrame {
  constructor(host) { this.host = host; }

  ready(graphics) {
    const backend = graphics.backend;
    if (this.host.document.hidden || graphics.active !== 'webgpu' || !backend?.canvas.isConnected) return false;
    if (this.frame?.backend === backend) return this.frame.done;
    const pending = backend.pending.at(-1);
    if (!pending) return false;
    const frame = this.frame = { backend, done: false };
    pending.then(() => { frame.done = true; }, error => {
      if (this.frame !== frame) return;
      this.frame = null;
      this.fail?.(error, true);
    });
    return false;
  }
}

export class MobileStart extends FirstFrame {
  constructor(host, offer = offerReload) {
    super(host);
    this.offer = offer;
    this.visibility = () => {
      if (!this.label && this.dismiss) return; // A confirmed stall owns its completion callback.
      this.frame = null;
      this.oldest = null;
      if (this.label) this.arm();
    };
  }

  begin(label) {
    this.stop();
    this.percent = 0;
    this.host.document.addEventListener('visibilitychange', this.visibility);
    this.phase(label);
  }

  phase(label) {
    if (this.label === label) return;
    this.label = label;
    this.clear?.();
    this.clear = markStart(this.host, label);
    this.arm();
  }

  progress(percent) {
    if (percent <= this.percent) return;
    this.percent = percent;
    this.arm();
  }

  arm() {
    this.host.clearTimeout(this.timer);
    if (this.problem) return;
    this.dismiss?.();
    this.dismiss = null;
    if (!this.label || this.host.document.hidden) return;
    this.timer = this.host.setTimeout(() => {
      if (!this.host.document.hidden && !this.host.document.getElementById?.('atc-creator'))
        this.dismiss = this.offer(this.host, '„' + this.label + '“ trvá déle. Můžeš ještě počkat.');
    }, 25000);
  }

  fail(error, gpu = false) {
    if (!this.label) return;
    this.problem = true;
    this.host.clearTimeout(this.timer);
    this.dismiss?.();
    this.dismiss = this.offer(this.host, '„' + this.label + '“ ' + startProblem(error, gpu));
  }

  stop() {
    this.host.document.removeEventListener('visibilitychange', this.visibility);
    this.host.clearTimeout(this.timer);
    this.dismiss?.();
    this.clear?.();
    this.label = this.dismiss = this.clear = this.frame = this.oldest = null;
    this.problem = false;
  }

  // During the existing 45 s startup window check the queue just three
  // times, outside the render loop. The very same unresolved submission
  // across two checks is a stall. Don't count time away from the tab.
  entered() {
    const queue = this.frame?.backend.pending;
    this.stop();
    this.clear = markStart(this.host, 'První chvíle ve městě');
    let remaining = 3;
    this.host.document.addEventListener('visibilitychange', this.visibility);
    const check = () => {
      const oldest = !this.host.document.hidden && queue?.[0];
      if (oldest && oldest === this.oldest) {
        this.dismiss = this.offer(this.host, 'Čekám na dokončení snímku ve WebGPU.');
        const resume = () => { if (this.oldest === oldest) this.stop(); };
        oldest.then(resume, resume);
        return;
      }
      this.oldest = oldest;
      if (--remaining) this.timer = this.host.setTimeout(check, 15000);
      else this.stop();
    };
    this.timer = this.host.setTimeout(check, 15000);
  }
}

export const mobileStart = MOBILE && typeof window !== 'undefined' ? new MobileStart(window) : null;

// Give painting and completed requests a turn without waiting a whole
// display frame per slice. The fallback also runs in a hidden tab.
export function yieldToBrowser() {
  return globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0));
}

// Let the browser paint the label before a long synchronous preparation.
// Hidden tabs can suspend animation frames, so keep a bounded timer as well.
export function paintBeforeWork() {
  if (document.hidden) return;
  return new Promise(resolve => {
    const timeout = setTimeout(finish, 120);
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(finish); });
    function finish() {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      resolve();
    }
  });
}
