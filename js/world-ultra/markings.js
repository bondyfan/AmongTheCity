// The street sink has a spare pair of normalised coordinates on paint.
// Store the difference in metres from the original flat strip, not a
// second copy of the crossing. This survives either worker position codec.
export function crossingGrade(sink, start, x, z, ux, uz, levelAt) {
  if (!sink.ln || sink.pos.length===start) return;
  const {pos,ln}=sink;
  for (let i=start;i<pos.length;i+=3) {
    const px=pos[i], pz=pos[i+2];
    const y=levelAt(px,pz,(px-x)*ux+(pz-z)*uz);
    const diff=y-pos[i+1];
    if (!Number.isFinite(y) || Math.abs(diff)>.46) {
      // If the survey jumped to a different deck keep the entire
      // crossing as authored, including all its sibling bars.
      ln.fill(0,start/3*2,i/3*2);
      return;
    }
    const j=i/3*2;
    ln[j]=.5+diff;
    ln[j+1]=1;
  }
}
