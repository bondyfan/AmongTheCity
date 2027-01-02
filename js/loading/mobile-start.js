import { MOBILE, markStart } from '../mobile.js';
import { needsLandscape } from '../mobile-screen.js';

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

  begin(label, choice) {
    this.stop();
    // Older local characters use the welcome checkpoint instead of resumePos.
    // Keep only the decision, never the character or their coordinates.
    this.savedView = !!(choice?.mode === 'single' && choice.freeroam && !choice.freeOpening &&
      !choice.restartFree && !choice.race && !choice.memory &&
      (choice.resumePos || (choice.welcome && choice.freeCheckpoint != null)));
    this.percent = 0;
    this.host.document.addEventListener('visibilitychange', this.visibility);
    this.host.document.addEventListener('atc:orientation', this.visibility);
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

  // The city frame proves the GPU works. A new character also needs a
  // picture from the film, which can arrive on a separate video clock.
  canReveal(graphics, filming, phase) {
    if (this.problem || this.interrupted) return false;
    if (this.opening && filming) return false;
    if (!this.ready(graphics)) {
      if (!this.opening && this.frame) phase('Čekám na dokončení snímku ve WebGPU');
      return false;
    }
    if (!filming) return true;
    this.opening = this.frame.backend;
    phase('Spouštím film');
    return false;
  }

  picture(graphics, video) {
    if (!this.opening || this.problem || this.interrupted || this.host.document.hidden ||
        graphics.active !== 'webgpu' || graphics.backend !== this.opening || !this.opening.canvas.isConnected) return false;
    if (video) return true;
    // The first live camera needs its own completed submission. A previous
    // street view cannot stand in for the train when the movie is missing.
    if (!this.live) {
      this.live = true;
      this.frame = null;
    }
    return this.ready(graphics);
  }

  contextInterrupted(lost) {
    if (this.problem || this.interrupted === lost) return;
    this.interrupted = lost;
    this.frame = this.oldest = null;
    this.dismiss?.();
    this.dismiss = null;
    if (this.label) this.arm();
    if (lost) this.dismiss = this.offer(this.host, 'Vykreslování se přerušilo. Čekám na obnovení grafiky.');
  }

  arm() {
    this.host.clearTimeout(this.timer);
    if (this.problem || this.interrupted) return;
    this.dismiss?.();
    this.dismiss = null;
    if (!this.label || this.host.document.hidden || needsLandscape) return;
    this.timer = this.host.setTimeout(() => {
      if (!this.host.document.hidden && !this.host.document.getElementById?.('atc-creator'))
        this.dismiss = this.offer(this.host, this.label + '… Můžeš ještě počkat nebo obnovit stránku.');
    }, 25000);
  }

  fail(error, gpu = false) {
    this.problem = true;
    this.host.clearTimeout(this.timer);
    this.dismiss?.();
    const phase = this.label ? '„' + this.label + '“ ' : '';
    this.dismiss = this.offer(this.host, phase + startProblem(error, gpu));
  }

  stop() {
    this.host.document.removeEventListener('visibilitychange', this.visibility);
    this.host.document.removeEventListener('atc:orientation', this.visibility);
    this.host.clearTimeout(this.timer);
    this.dismiss?.();
    this.clear?.();
    this.label = this.dismiss = this.clear = this.frame = this.oldest = null;
    this.problem = this.interrupted = this.live = false;
    this.savedView = false;
    this.opening = null;
  }

  // Watch the first 45 s and any longer opening outside the render loop.
  // The same pending submission across two visible checks is a stall.
  entered() {
    const queue = (this.frame?.backend ?? this.opening)?.pending;
    this.stop();
    this.clear = markStart(this.host, 'První chvíle ve městě');
    let remaining = 3;
    this.host.document.addEventListener('visibilitychange', this.visibility);
    const check = () => {
      const oldest = !this.host.document.hidden && !this.interrupted && queue?.[0];
      if (oldest && oldest === this.oldest) {
        this.dismiss = this.offer(this.host, 'Čekám na dokončení snímku ve WebGPU.');
        const resume = () => { if (!this.problem && this.oldest === oldest) this.stop(); };
        oldest.then(resume, error => { if (this.oldest === oldest) this.fail(error,true); });
        return;
      }
      this.oldest = oldest;
      if (--remaining > 0 || this.interrupted || this.host.document.body?.classList.contains('story-cinema'))
        this.timer = this.host.setTimeout(check, 15000);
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
