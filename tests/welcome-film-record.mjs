// Test-only, inside the browser. Observe the same two speaker inputs as
// audio.js without intercepting, filtering or feeding anything back.
export function installRecorder() {
  window.captureGameMix = async (ctx, street, dry) => {
    const url = URL.createObjectURL(new Blob([`
      class Recorder extends AudioWorkletProcessor {
        constructor() {
          super();
          this.pcm = new Float32Array(16384);
          this.at = 0;
        }
        process([channels], [output]) {
          if (!this.at) this.frame = currentFrame;
          else if (currentFrame !== this.frame + this.at/2) {
            this.port.postMessage({jump:[this.frame + this.at/2,currentFrame]});
          }
          // An unconnected input is silent. The silent output keeps the
          // browser pulling the recorder through graph changes.
          const [left = output[0], right = left] = channels;
          for (let i=0;i<left.length;i++) {
            this.pcm[this.at++] = left[i];
            this.pcm[this.at++] = right[i];
          }
          if (this.at === this.pcm.length) {
            this.port.postMessage({frame:this.frame, block:this.pcm}, [this.pcm.buffer]);
            this.pcm = new Float32Array(16384);
            this.at = 0;
          }
          return true;
        }
      }
      registerProcessor('game-output', Recorder);
    `],{type:'text/javascript'}));
    try { await ctx.audioWorklet.addModule(url); }
    finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(ctx,'game-output',{
      channelCount:2, channelCountMode:'explicit',
    });
    const chunks = [], jumps = [];
    node.port.onmessage = ({data}) => {
      if (data.jump) { jumps.push(data.jump); return; }
      // Retain the whole take even if the drive is still draining JPEGs.
      if (mix.length && data.frame / ctx.sampleRate > mix[0].audioTime + 43) return;
      chunks.push(data);
      if (chunks.length * 8192 > ctx.sampleRate * 45) chunks.shift();
    };
    street.connect(node);
    dry.connect(node);
    node.connect(ctx.destination);
    window.recording = {
      stop() {
        street.disconnect(node);
        dry.disconnect(node);
        node.disconnect();
        node.port.close();
        const filmStart = (mix[0].audioTime - mix[0].offset) * ctx.sampleRate;
        while (chunks.length>1 && chunks[1].frame < filmStart - ctx.sampleRate) chunks.shift();
        return {sampleRate:ctx.sampleRate, frames:chunks.map(c=>c.frame), jumps};
      },
      bytes(first) {
        let binary = '';
        for (const {block} of chunks.slice(first,first+16)) {
          const b = new Uint8Array(block.buffer);
          for (let j=0;j<b.length;j+=8192) binary += String.fromCharCode(...b.subarray(j,j+8192));
        }
        return btoa(binary);
      },
    };
  };
}
