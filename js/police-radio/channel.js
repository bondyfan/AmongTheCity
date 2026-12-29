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

  busy(forReply = false) {
    if (!this.current) return false;
    // The dispatcher polls every 150 ms. Reserve a reply just ahead of
    // time and let the audio clock time the overlap independently of FPS.
    const deadline = forReply ? this.current.handover - .13 : this.current.until;
    return this.graph.ctx.currentTime < deadline;
  }

  play(parts) {
    this.outgoing = this.current;
    this.current = transmit(this.graph, this.bank, parts, undefined, this.outgoing);
  }

  spikeVoice() {
    const name = warnings[this.warningIndex ?? 0];
    const voice = cachedSound(name);
    if (voice === undefined) warmSounds([name]);
    return voice;
  }

  playSpikeWarning(voice) {
    this.outgoing = this.current;
    const tx = this.current = transmitRecording(this.graph, voice, undefined, this.outgoing);
    this.warningIndex = this.warningIndex ? 0 : 1;
    return () => {
      if (this.current === tx) {
        tx.stop();
        this.current = this.outgoing;
        this.outgoing = null;
      } else if (this.outgoing === tx) {
        tx.stop();
        this.outgoing = null;
      }
    };
  }

  duck(on) {
    this.outgoing?.duck(on);
    this.current?.duck(on);
  }

  cancel() {
    this.outgoing?.stop();
    this.current?.stop();
    this.outgoing = this.current = null;
  }

  release() {
    const request = this.request;
    this.request = this.graph = this.bank = null;
    request?.abort();
    this.cancel();
  }
}
