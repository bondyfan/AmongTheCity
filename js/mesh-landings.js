// Worker replies become uploads on the next draw. A road overlay and a
// terrain cell have the same cost there, even though they use separate queues.
export class MeshLandings {
  constructor(world, deadline) {
    this.deadline = deadline;
    this.left = world.landBytes ?? Infinity;
    this.driving = world.workersFirst && Number.isFinite(this.left);
    this.taken = false;
    this.waiting = false;
  }

  take(job) {
    let bytes = 0;
    const buffers = job.reply?.payload?.buffers;
    if (buffers) for (const buffer of buffers) bytes += buffer.byteLength;
    // Always admit the first reply, including a single oversized mesh.
    // Aircraft retain their original throughput rule (check after landing).
    if (this.taken && (performance.now() > this.deadline ||
        this.left < (this.driving ? bytes : 0))) {
      this.waiting = true;
      return false;
    }
    this.left -= bytes;
    this.taken = true;
    return true;
  }
}
