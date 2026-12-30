import { MAX_FILE } from './album.js';

export const filters = [
  ['none', 'Originál'], ['warm', 'Zlatá hodina'], ['blue', 'Modrá hodina'],
  ['mono', 'Černobílý'], ['sepia', 'Sépie'],
];

export function crop(width, height, format, maxEdge) {
  const aspect = ({ square: 1, portrait: 9/16, wide: 16/9 })[format] || width / height;
  const w = Math.min(width, height * aspect), h = Math.min(height, width / aspect);
  const k = Math.min(1, maxEdge / Math.max(w, h));
  const even = x => Math.max(2, 2 * Math.floor(x * k / 2));
  return { width: even(w), height: even(h) };
}

export function surface() {
  const canvas = document.createElement('canvas');
  const paint = canvas.getContext('2d', { alpha: false });
  if (!paint) throw Error('canvas');
  return {
    canvas,
    draw(source, { format, filter, exposure } = {}, maxEdge, fixed = false) {
      const w = source.width, h = source.height;
      if (!w || !h) throw Error('size');
      if (!fixed) {
        const size = crop(w, h, format, maxEdge);
        if (canvas.width !== size.width) canvas.width = size.width;
        if (canvas.height !== size.height) canvas.height = size.height;
      }
      const { width, height } = canvas, aspect = width / height;
      const sw = Math.min(w, h * aspect), sh = Math.min(h, w / aspect);
      paint.drawImage(source, (w-sw)/2, (h-sh)/2, sw, sh, 0, 0, width, height);
      // Canvas blend modes also work where Canvas2D.filter is unavailable.
      const tone = (mode, color) => {
        paint.globalCompositeOperation = mode;
        paint.fillStyle = color;
        paint.fillRect(0, 0, width, height);
      };
      if (filter === 'mono' || filter === 'sepia') tone('saturation', '#888');
      if (filter === 'sepia') tone('soft-light', '#da9c54');
      if (filter === 'warm') tone('soft-light', '#ee9b51');
      if (filter === 'blue') tone('soft-light', '#568ddf');
      if (exposure) {
        paint.globalAlpha = Math.abs(exposure) / 100;
        tone('source-over', exposure > 0 ? '#fff' : '#000');
        paint.globalAlpha = 1;
      }
      paint.globalCompositeOperation = 'source-over';
    },
    release() { canvas.width = canvas.height = 1; },
  };
}

function encode(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(file => file?.size ? resolve(file) : reject(Error('encode')), 'image/jpeg', quality);
  });
}

async function poster(canvas) {
  const mini = surface();
  try {
    mini.draw(canvas, undefined, 512);
    return await encode(mini.canvas, .81);
  } finally { mini.release(); }
}

export async function photograph(source, look) {
  const image = surface();
  try {
    image.draw(source, look, 1920);
    const { width, height } = image.canvas;
    const [file, cover] = await Promise.all([encode(image.canvas, .92), poster(image.canvas)]);
    return { kind: 'photo', width, height, file, poster: cover };
  } finally { image.release(); }
}

export function videoType(canvas) {
  if (!canvas.captureStream || !globalThis.MediaRecorder?.isTypeSupported) return null;
  return ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
}

// Only the filtered game frame is in this stream. No microphone, display
// capture, DOM, soundtrack, or network access. The wall clock also caps a
// recording when the GPU has stopped presenting.
export function record(canvas, seconds) {
  const mimeType = videoType(canvas);
  if (!mimeType) throw Error('unsupported');
  const { width, height } = canvas;
  let recorder, bytes = 0, stopped = false, released = false, timer, timeout;
  const chunks = [];
  const stream = canvas.captureStream(24);
  const cleanup = () => {
    clearTimeout(timer);
    clearTimeout(timeout);
    if (!released) for (const track of stream.getTracks()) track.stop();
    released = true;
  };
  let fail;
  const result = new Promise((resolve, reject) => {
    fail = error => {
      stopped = true;
      if (recorder?.state === 'recording') {
        try { recorder.stop(); } catch { /* encoder already detached */ }
      }
      cleanup();
      reject(error);
    };
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3200000 });
      recorder.ondataavailable = ({ data }) => {
        if (!data?.size) return;
        bytes += data.size;
        if (bytes > MAX_FILE) fail(Error('size'));
        else chunks.push(data);
      };
      recorder.onerror = () => fail(Error('encoder'));
      recorder.onstop = () => {
        stopped = true;
        cleanup();
        if (!chunks.length) return reject(Error('empty'));
        resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
      };
      recorder.start(500);
    } catch (error) { fail(error); }
  });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      recorder.stop();
      // Stop producing video immediately on Escape. Encoded chunks are
      // delivered asynchronously, including the final partial second.
      cleanup();
      timeout = setTimeout(() => fail(Error('timeout')), 2500);
    } catch (error) { fail(error); }
  };
  if (!stopped) timer = setTimeout(stop, Math.min(12, seconds) * 1000);
  const done = Promise.all([result, stopped ? null : poster(canvas)]).then(([file, cover]) =>
    ({ kind: 'video', width, height, file, poster: cover }))
    .catch(error => { fail(error); throw error; });
  return { stop, done };
}
