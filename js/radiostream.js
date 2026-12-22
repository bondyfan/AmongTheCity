// Feed live MP3 directly into Web Audio on phones. A native media player
// must never be audible in parallel with the door speakers or the club.
// The decoder loads only when someone actually starts a station.
export class RadioStream {
  constructor(ctx, liveOffset) {
    this.ctx = ctx;
    this.liveOffset = liveOffset;
    this.output = ctx.createGain();
    this.controller = new AbortController();
    this.sources = new Set();
    this.next = 0;
    this.last = 0;
  }

  get currentTime() {
    return this.start == null ? 0 : Math.max(0, this.ctx.currentTime - this.start);
  }

  close() {
    this.controller.abort();
    this.wake?.();
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.output.disconnect();
  }

  schedule({ channelData, samplesDecoded, sampleRate }) {
    if (!samplesDecoded) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(2, samplesDecoded, sampleRate);
    for (let ch = 0; ch < 2; ch++)
      buffer.copyToChannel(channelData[ch] ?? channelData[0], ch);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.output);
    this.sources.add(source);
    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);
      if (this.currentTime - this.last > .25) {
        this.last = this.currentTime;
        this.ontimeupdate?.();
      }
      if (!this.sources.size) this.onwaiting?.();
    };
    // Schedule by the audio clock, independent of frame rate. Refill a
    // short jitter buffer on first play and after a network interruption.
    if (this.next <= ctx.currentTime) {
      this.next = ctx.currentTime + .45;
      this.start ??= this.next;
    }
    source.start(this.next);
    this.next += buffer.duration;
    if (this.sources.size === 1) this.onplaying?.();
  }

  async play() {
    const { signal } = this.controller;
    const { MPEGDecoder } = await import('mpg123-decoder');
    if (signal.aborted) return;
    const decoder = new MPEGDecoder({ enableGapless: false });
    await decoder.ready;
    try {
      if (signal.aborted) return;
      const headers = this.liveOffset ? { Range: 'bytes=' + this.liveOffset + '-' } : {};
      const response = await fetch(this.src, { mode: 'cors', credentials: 'omit', cache: 'no-store', signal, headers });
      if (!response.ok || !response.body) throw Error('Radio stream unavailable');
      const reader = response.body.getReader();
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) { this.onended?.(); return; }
        // Stations send a burst on connection. Limit decoded audio in
        // memory and let the stream apply backpressure to the next read.
        for (let i = 0; i < value.length; i += 8192) {
          while (!signal.aborted && this.next - this.ctx.currentTime > 3) {
            await new Promise(resolve => {
              const timer = setTimeout(resolve, 250);
              this.wake = () => { clearTimeout(timer); resolve(); };
            });
            this.wake = null;
          }
          if (signal.aborted) return;
          this.schedule(decoder.decode(value.subarray(i, i + 8192)));
        }
      }
    } finally { decoder.free(); }
  }
}
