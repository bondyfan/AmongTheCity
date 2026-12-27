import { transmit } from './transmitter.js';

// Keep the long decoded recording off the permanent effects cache. A late
// decode may populate the bank but can never start an obsolete transmission.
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

  duck(on) { this.current?.duck(on); }

  cancel() {
    if (this.current && this.graph.ctx.currentTime < this.current.until) this.current.stop();
    this.current = null;
  }

  release() {
    this.cancel();
    this.request?.abort();
    this.request = this.graph = this.bank = null;
  }
}
