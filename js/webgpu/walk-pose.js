// The two fractional row numbers share the same strike phase, even when
// the clips have different frame counts. Interpolate directly into the
// existing palette. No extra storage buffers, draws or per-walker arrays.
export function writeWalkPose(out, start, texture, a, b, weight) {
  const { width } = texture.image;
  const cache = texture.poseRows;
  const data = cache?.data ?? texture.image.data;
  const next = texture.userData.nextPoseRow;
  const rowA = Math.floor(a), rowB = Math.floor(b);
  const fa = a - rowA, fb = b - rowB;
  const wa = (1 - fa) * (1 - weight), wb = fa * (1 - weight);
  const wc = (1 - fb) * weight, wd = fb * weight;
  const stride = width * 4;
  let ia = rowA * stride, ib = next[rowA] * stride;
  let ic = rowB * stride, id = next[rowB] * stride;
  if (cache) {
    ia = cache.offset(rowA);
    ib = cache.offset(next[rowA]);
    ic = cache.offset(rowB);
    id = cache.offset(next[rowB]);
  }
  const end = ia + stride;
  for (let j = start; ia < end; j += 16) {
    for (let k = j; k < j + 3; k++, ia += 4, ib += 4, ic += 4, id += 4) {
      out[k] = data[ia]*wa + data[ib]*wb + data[ic]*wc + data[id]*wd;
      out[k+4] = data[ia+1]*wa + data[ib+1]*wb + data[ic+1]*wc + data[id+1]*wd;
      out[k+8] = data[ia+2]*wa + data[ib+2]*wb + data[ic+2]*wc + data[id+2]*wd;
      out[k+12] = data[ia+3]*wa + data[ib+3]*wb + data[ic+3]*wc + data[id+3]*wd;
    }
    out[j+3] = out[j+7] = out[j+11] = 0;
    out[j+15] = 1;
  }
}
