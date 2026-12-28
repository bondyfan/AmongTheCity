import { transmit, transmitRecording } from './transmitter.js';
import { cachedSound, warmSounds } from '../audio.js';

const warnings = ['police-spikes1','police-spikes2'];

// The request also identifies the owner of the decoded bank. decodeAudioData
// cannot be aborted, so verify ownership even after decoding has finished.
export class RadioChannel {
  constructor(audioGraph) {
    this.audioGraph = audioGraph;
  }

  ready() {
    this.graph ??= this.audioGraph();
    if (this.graph?.ctx.state !== 'running') return false;
    if (!this.request) {
      const request = this.request = new AbortController();
      const {ctx} = this.graph;
      fetch('assets/sounds/police-radio.mp3', {signal:request.signal})
        .then(r => {
          if (request !== this.request) return;
          if (!r.ok) throw Error('Missing police radio');
          return r.arrayBuffer();
        })
        .then(data => {
          if (request !== this.request) return;
          // Decode the long mono bank at source rate. At 48 kHz, decoding
          // directly on the mixer would double its resident PCM memory.
          const decoder = ctx.sampleRate > 24000 && typeof OfflineAudioContext !== 'undefined'
            ? new OfflineAudioContext(1, 1, 24000) : ctx;
          return decoder.decodeAudioData(data);
        })
        .then(bank => {
          if (request === this.request) this.bank = bank;
        })
        .catch(() => {}); // optional audio, retry on the next incident
    }
    return !!this.bank;
  }

  busy() {
    return !!this.current && this.graph.ctx.currentTime < this.current.until + .35;
  }

  play(parts) {
    this.current = transmit(this.graph, this.bank, parts);
  }

  spikeVoice() {
    const name = warnings[this.warningIndex ?? 0];
    const voice = cachedSound(name);
    if (voice === undefined) warmSounds([name]);
    return voice;
  }

  playSpikeWarning(voice) {
    const tx = this.current = transmitRecording(this.graph,voice);
    this.warningIndex = this.warningIndex ? 0 : 1;
    return () => { if (this.current === tx) this.cancel(); };
  }

  duck(on) { this.current?.duck(on); }

  cancel() {
    const current = this.current;
    this.current = null;
    current?.stop();
  }

  release() {
    const request = this.request;
    this.request = this.graph = this.bank = null;
    request?.abort();
    this.cancel();
  }
}
