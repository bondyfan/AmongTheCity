// getImageData owns a copy of the pixels. Reuse its bytes for the final
// WebGPU upload. Only one scanline has to survive the row swap.
export function flipAtlasPixels(pixels, width, height, mask) {
  const stride = width * 4;
  const out = new Uint8Array(pixels.buffer, pixels.byteOffset, height * stride);
  if (mask) {
    for (let i = 0; i < out.length; i += 4) out[i + 3] = mask[i];
  }
  const row = new Uint8Array(stride);
  for (let top = 0, bottom = out.length - stride; top < bottom; top += stride, bottom -= stride) {
    row.set(out.subarray(top, top + stride));
    out.copyWithin(top, bottom, bottom + stride);
    out.set(row, bottom);
  }
  return out;
}
