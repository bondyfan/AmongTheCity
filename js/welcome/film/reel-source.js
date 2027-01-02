import { reelLength } from './reel-cut.js';

const root = '/film/uvod-ultra-01/';
const playlist = root + 'index.m3u8';

// Safari manages this VOD itself. Other browsers receive the same fMP4
// fragments, with one decoder and a bounded sliding window of source data.
export function attachReel(video, signal, failed) {
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = playlist;
    return;
  }
  if (!globalThis.MediaSource) throw Error('HLS');
  const media = new MediaSource();
  const url = URL.createObjectURL(media);
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), {once:true});
  media.addEventListener('sourceopen', () => open().catch(failed), {once:true,signal});
  video.src = url;

  async function get(name) {
    const response = await fetch(root + name, {signal});
    if (!response.ok) throw Error(name);
    return response;
  }
  async function open() {
    const list = await (await get('index.m3u8')).text();
    const parts = list.split(/\r?\n/).filter(line => /^u\d+\.m4s$/.test(line));
    if (!parts.length || !list.includes('#EXT-X-ENDLIST')) throw Error('Incomplete reel');
    const init = new Uint8Array(await (await get('init.mp4')).arrayBuffer());
    if (signal.aborted) return;
    // Use the AVC configuration of this exact export.
    const pos = init.findIndex((b,i) => b===97 && init[i+1]===118 && init[i+2]===99 && init[i+3]===67);
    if (pos < 0) throw Error('Missing avcC');
    const codec = Array.from(init.slice(pos+5,pos+8), b => b.toString(16).padStart(2,'0')).join('');
    const buffer = media.addSourceBuffer('video/mp4; codecs="avc1.' + codec + '"');
    let index = 0, fetching = false;
    media.duration = reelLength;
    async function pump() {
      if (fetching || buffer.updating || media.readyState !== 'open' || signal.aborted) return;
      if (index === parts.length) return media.endOfStream();
      if (buffer.buffered.length) {
        const time = video.currentTime;
        if (time - buffer.buffered.start(0) > 6) return buffer.remove(0,time-3);
        if (buffer.buffered.end(buffer.buffered.length-1) - time > 7) return;
      }
      fetching = true;
      const bytes = await (await get(parts[index++])).arrayBuffer();
      fetching = false;
      if (!signal.aborted) buffer.appendBuffer(bytes);
    }
    const next = () => pump().catch(failed);
    buffer.addEventListener('error', failed, {signal});
    buffer.addEventListener('updateend', next, {signal});
    video.addEventListener('timeupdate', next, {signal});
    buffer.appendBuffer(init);
  }
}
