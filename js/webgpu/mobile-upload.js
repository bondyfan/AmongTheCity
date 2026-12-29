// writeBuffer copies the supplied view on the content timeline. The CPU
// workspace can be reused as soon as the call returns, even if GPU commands
// are still pending. Never keep a one-off oversized allocation around.
const maxWords = 1024 * 1024;
let workspace, busy = false;

export function writeMobileVertices(device, buffer, attributes, usage, stride, pack, upload) {
  const words = attributes.position.count * stride / Float32Array.BYTES_PER_ELEMENT;
  // A custom attribute getter can itself cause another upload.
  if (busy || words > maxWords) return upload(device, buffer, pack(attributes), usage);
  busy = true;
  try {
    if (!workspace || workspace.length < words) {
      workspace = new Float32Array(2 ** Math.ceil(Math.log2(Math.max(1024, words))));
    }
    // Absent attributes and unused bytes must match a fresh zeroed array.
    // The tile packer also uses the exact view length for its UV loop.
    const floats = workspace.subarray(0, words);
    floats.fill(0);
    const data = pack(attributes, { floats, initial:true });
    return upload(device, buffer, data, usage);
  } finally {
    busy = false;
  }
}
