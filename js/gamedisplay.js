import { desktopMonitor, windows } from './windows-desktop.js';
import { MOBILE } from './mobile.js';
import { AutoQuality, MOBILE_GAP } from './auto-quality.js';

// Fixed ratios keep their existing meaning. Auto is a separate choice and
// changes only the 3D buffer. Text and the HUD stay at their CSS size.
export const AUTO_SCALE = 0;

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
  constructor(renderer, meter, threeRevision) {
    this.renderer = renderer;
    this.meter = meter;
    this.threeLabel = threeRevision ? '  ·  r' + threeRevision : '';
    this.monitor = desktopMonitor();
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
    this.auto = scale === AUTO_SCALE && !managedRatio ? AutoQuality.resolutionOnly(MOBILE) : null;
    const style = this.renderer.domElement.style;
    style.width = w + 'px';
    style.height = h + 'px';
    this.applyScale(managedRatio ?? this.auto?.ratio ?? scale);
  }

  applyScale(ratio) {
    this.renderer.setDrawingBufferSize(this.width, this.height, ratio);
    this.resetMeter();
  }

  setApi(api, adapter) {
    if (this.api === api && this.adapter === adapter) return;
    this.api = api;
    this.adapter = adapter;
    if (windows) {
      for (const label of document.querySelectorAll('.atc-win-adapter'))
        label.textContent = api === 'webgpu' ? 'WebGPU · ' + adapter : 'WebGPU není aktivní';
    }
    this.resetMeter();
    this.auto?.pause();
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
    this.monitor?.(sampling && this.api === 'webgpu' ? stamp : null, this.adapter);
    const el = this.meter;
    if (this.auto?.sample(sampling ? stamp : null) === 'ratio') {
      this.applyScale(this.auto.ratio);
      this.last = stamp;
      return;
    }
    if (!Number.isFinite(stamp)) {
      if (this.last) this.resetMeter();
      return this.hide();
    }
    const ms = stamp - this.last;
    if (this.last && ms > 0 && ms < (MOBILE ? MOBILE_GAP : 250)) {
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
      + this.threeLabel + '  ·  ' + canvas.width + '×' + canvas.height + auto + '  ·  ';
    el.append(this.adapter || this.gpu);
    if (!this.shown) el.classList.remove('hidden');
    this.shown = true;
  }
}
