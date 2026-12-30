// SnowRuts writes consecutive pairs of profiles into an interleaved ring.
// The cursor belongs to the device cache. Other views can consume Three's
// update ranges independently, and a restored device starts from scratch.
export function writeMobileRuts(device, entry, attributes, ring, stride, pack) {
  const capacity = attributes.position.count;
  const end = ring.written;
  const fresh = !entry.vertices || entry.ring !== ring;
  let first = fresh ? 0 : entry.written;
  if (end - first >= capacity) first = 0;
  const count = Math.min(capacity, end - first);
  if (!entry.vertices) {
    entry.vertices = device.createBuffer({
      size: capacity * stride, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
  }
  // Keep staging small even after a camera cut. Only these same five
  // attributes ever use it, so padding bytes stay at their initial zero.
  if (!entry.rutStage) {
    const floats = new Float32Array(1024 * stride / 4);
    entry.rutStage = { floats, bytes:new Uint8ClampedArray(floats.buffer), signed:new Int8Array(floats.buffer) };
  }
  for (let offset = first % capacity, left = count; left > 0;) {
    const n = Math.min(1024, capacity - offset, left);
    const data = pack(attributes, entry.rutStage, offset, offset+n, 0);
    device.queue.writeBuffer(entry.vertices, offset*stride, data, 0, n*stride/4);
    left -= n;
    offset = (offset+n) % capacity;
  }
  entry.ring = ring;
  entry.written = end;
}
