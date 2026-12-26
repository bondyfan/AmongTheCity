// Fixed ratios keep their existing meaning. Auto is a separate choice and
// changes only the 3D buffer. Text and the HUD stay at their CSS size.
export const AUTO_SCALE = 0;
const STEPS = [1, .875, .75];

class AdaptiveScale {
  constructor() {
    this.level = 0;
    this.trial = null;
    this.blockedAt = 0;
    this.retryUp = 0;
    this.restart();
  }

  get ratio() { return STEPS[this.level]; }

  restart() {
    this.elapsed = this.frames = this.fast = 0;
    this.settle = 750;
  }

  // Use several seconds of visible rAF intervals. Skip resize stalls and
  // cap the influence of a single streaming hitch. A 30 Hz display or a
  // busy CPU can give the same reading as a GPU struggling at 30 fps.
  sample(ms) {
    if (this.settle > 0) { this.settle -= ms; return; }
    this.elapsed += Math.min(ms, 120);
    this.frames++;
    if (this.elapsed < 2400) return;
    const fps = this.frames * 1000 / this.elapsed;
    this.elapsed = this.frames = 0;

    if (this.trial) {
      const { from, baseline } = this.trial;
      const reduced = this.level > from;
      this.trial = null;
      if (reduced && fps < baseline * 1.08) {
        // No real gain. Keep the sharper picture until the load changes.
        this.level = from;
        this.blockedAt = fps;
      } else if (!reduced && fps < 51) {
        this.level = from;
        this.retryUp = 24;
      }
      return;
    }
    if (this.retryUp > 0) this.retryUp--;
    if (Math.abs(fps - this.blockedAt) > this.blockedAt * .15) this.blockedAt = 0;
    this.fast = fps >= 57 ? this.fast + 1 : 0;
    let next = this.level;
    if (fps < 49 && !this.blockedAt) next = fps < 38 ? STEPS.length - 1 : Math.min(STEPS.length - 1, next + 1);
    else if (this.fast >= 3 && !this.retryUp) next = Math.max(0, next - 1);
    if (next !== this.level) {
      this.trial = { from: this.level, baseline: fps };
      this.level = next;
    }
  }
}

// The driver may redact or disable the extension. Query only on demand
// and insert the result as text. Never send or store a hardware identifier.
export function gpuLabel(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const name = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      return name.replace(/^ANGLE \([^,]+, (?:ANGLE Metal Renderer: )?/, '')
        .split(/,| \(0x| Direct3D/)[0].trim() || 'GPU nezjištěna';
    }
  } catch { /* restricted context */ }
  return 'GPU nezjištěna';
}

export class GameDisplay {
  constructor(renderer, meter) {
    this.renderer = renderer;
    this.meter = meter;
    this.history = new Float32Array(120);
    this.resetMeter();
    renderer.domElement.addEventListener('webglcontextrestored', () => { this.gpu = null; });
  }

  // Three's setPixelRatio also resizes the canvas, even when unchanged.
  // Set size and ratio in one operation, never on a volume or HUD change.
  resize(w, h, dpr, mode, managedRatio) {
    w = Math.max(1, w);
    h = Math.max(1, h);
    const scale = mode === 2 ? Math.min(dpr || 1, 2) : mode;
    if (scale !== AUTO_SCALE) managedRatio = undefined;
    if (scale === this.scale && w === this.width && h === this.height && managedRatio === this.managedRatio) return;
    this.width = w;
    this.height = h;
    this.scale = scale;
    // Auto quality owns both decisions when both controls are automatic.
    this.managedRatio = managedRatio;
    this.auto = scale === AUTO_SCALE && !managedRatio ? new AdaptiveScale() : null;
    const style = this.renderer.domElement.style;
    style.width = w + 'px';
    style.height = h + 'px';
    this.applyScale(managedRatio ?? this.auto?.ratio ?? scale);
  }

  applyScale(ratio) {
    this.renderer.setDrawingBufferSize(this.width, this.height, ratio);
    this.auto?.restart();
    this.resetMeter();
  }

  setApi(api, adapter) {
    if (this.api === api && this.adapter === adapter) return;
    this.api = api;
    this.adapter = adapter;
    this.resetMeter();
    this.auto?.restart();
    this.hide();
  }

  resetMeter() {
    this.last = this.paintAt = this.index = this.count = this.total = 0;
    this.fps = this.frameMs = 0;
  }

  hide() {
    if (this.shown) {
      this.meter.classList.add('hidden');
      this.shown = false;
    }
  }

  // The average rate is frame count divided by elapsed time. Averaging
  // individual rates overstates it on alternating slow and fast frames.
  frame(stamp, show, sampling = true) {
    const el = this.meter;
    if (!Number.isFinite(stamp)) {
      if (this.last) { this.resetMeter(); this.auto?.restart(); }
      return this.hide();
    }
    const ms = stamp - this.last;
    if (this.last && ms > 0 && ms < 250) {
      if (!sampling) this.auto?.restart();
      if (this.auto && sampling) {
        this.auto.sample(ms);
        if (this.auto.ratio !== this.renderer.getPixelRatio()) {
          this.applyScale(this.auto.ratio);
          this.last = stamp;
          return;
        }
      }
      const h = this.history;
      if (this.count === h.length) this.total -= h[this.index];
      else this.count++;
      h[this.index] = ms;
      this.total += h[this.index];
      this.index = (this.index + 1) % h.length;
      this.frameMs = this.total / this.count;
      this.fps = Math.round(1000 / this.frameMs);
    }
    this.last = stamp;
    if (!show || !el) return this.hide();
    if (this.count < 2 || stamp < this.paintAt) return;
    this.paintAt = stamp + 250;
    if (!this.adapter) this.gpu ??= gpuLabel(this.renderer.getContext());
    const canvas = this.renderer.domElement;
    const ratio = this.managedRatio ?? this.auto?.ratio;
    const auto = ratio ? ' · auto ' + (100 * ratio).toLocaleString('cs-CZ') + ' %' : '';
    const cls = this.fps >= 50 ? '' : this.fps >= 30 ? 'mid' : 'low';
    let low = '';
    if (this.count >= 100) {
      const times = this.history.slice(0, this.count).sort();
      low = '  ·  1% low ' + Math.round(1000 / times[Math.ceil(this.count * .99) - 1]);
    }
    el.innerHTML = '<b class="' + cls + '">' + this.fps + '</b> FPS  ·  '
      + this.frameMs.toFixed(1) + ' ms' + low + '<br>' + (this.api === 'webgpu' ? 'WebGPU' : 'WebGL')
      + '  ·  ' + canvas.width + '×' + canvas.height + auto + '  ·  ';
    el.append(this.adapter || this.gpu);
    if (!this.shown) el.classList.remove('hidden');
    this.shown = true;
  }
}
