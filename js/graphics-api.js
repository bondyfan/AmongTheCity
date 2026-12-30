import { MOBILE } from './mobile.js';
import { preparePalac } from './palac/prepare-upload.js';
import { TurnGeometry } from './turn-geometry.js';
import { mobileSheets } from './loading/mobile-sheet.js';
import { drawWorld } from './premium/studio/frames.js';

// The original canvas keeps pointer lock and input listeners. Only the active
// world renderer presents a frame. Separate scenes own their WebGL cameras.
const loadRenderer = async fail => (await import('./webgpu/renderer.js')).openRenderer(fail);
const unavailable = 'WebGPU tady není dostupné. Zkus aktuální prohlížeč s hardwarovou akcelerací na HTTPS nebo localhostu.';

export class GraphicsApi {
  constructor(display, toast, load = loadRenderer, supported = !!globalThis.navigator?.gpu) {
    this.display = display;
    this.toast = toast;
    this.load = load;
    this.supported = supported;
    this.inWorld = false;
    this.adapter = null;
    this.active = 'webgl';
    this.generation = 0;
  }

  select(api = 'webgpu') {
    const generation = ++this.generation;
    this.release();
    mobileSheets(this.supported && api === 'webgpu');
    if (!this.supported) {
      if (api === 'webgpu') this.onFailure?.({ name:'NotSupportedError' });
      this.onStatus(unavailable, api === 'webgpu');
      return;
    }
    if (api !== 'webgpu') {
      this.onStatus('Experimentální režim. Některé efekty se mohou lišit.');
      return;
    }
    this.onStatus('Připravuji WebGPU…');
    const fail = err => {
      if (generation !== this.generation) return;
      ++this.generation;
      console.warn('WebGPU:', err);
      const interrupted = this.onFailure?.(err);
      this.release(interrupted);
      const reason = err?.name === 'NotSupportedError' ? unavailable :
        'WebGPU se nepodařilo spustit nebo bylo přerušeno.';
      if (interrupted) return this.onStatus(reason, true);
      this.onStatus(reason + ' Pokračuje WebGL.', true);
      this.toast('WebGPU není dostupné. Pokračuje WebGL.');
    };
    return this.load(fail).then(backend => {
      if (generation !== this.generation) return backend.dispose();
      this.backend = backend;
      this.fail = fail;
      this.onStatus('');
    }).catch(fail);
  }

  present(api, source = this.backend) {
    const adapter = api === 'webgpu' ? source.label : null;
    if (this.active === api && this.adapter === adapter) return;
    this.active = api;
    this.adapter = adapter;
    this.display.setApi(api, adapter);
  }

  schedule(next) {
    // Called at the start of a tick. The current frame can still be submitted
    // while we wait for the oldest of two outstanding frames to finish.
    const queue=this.inWorld && this.backend?.pending;
    if (queue?.length>=2) {
      const resume=()=>requestAnimationFrame(next);
      queue[0].then(resume,resume);
    } else requestAnimationFrame(next);
  }

  world(enabled, arena) {
    this.inWorld = enabled;
    // Keep the last city frame underneath the prepared arena for an instant
    // return, including when its device is lost between animation frames.
    if (!enabled && arena?.frames && arena.device && arena.context) {
      this.present('webgpu', arena);
      return;
    }
    if (!enabled && this.active === 'webgpu') {
      this.backend?.canvas.remove();
      this.present('webgl');
    }
  }

  render(frame) {
    if (!this.backend || !this.inWorld) return false;
    try {
      const { canvas } = this.backend;
      drawWorld(this.backend, frame, this.active);
      if (!MOBILE && frame.player?.inCar && !frame.opening)
        (this.turnGeometry ??= new TurnGeometry()).advance(this.backend, frame);
      else this.turnGeometry = null;
      if (!MOBILE && !frame.opening) preparePalac(this.backend, frame.world?.interiors?.palac?.approach);
      if (!canvas.isConnected) frame.renderer.domElement.after(canvas);
      this.present('webgpu');
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  release(interrupted = false) {
    this.turnGeometry = null;
    this.backend?.dispose();
    this.backend = null;
    this.present(interrupted ? null : 'webgl');
  }
}
