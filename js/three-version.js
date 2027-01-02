// Freeze the choice before the first scene import. Neither another tab nor a
// late worker should change the constructors in a running world.
const key = 'atc-three-revision';
export function readThreeRevision() {
  if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope)
    return /^atc-mesh-[a-z0-9-]+:r188$/.test(globalThis.name) ? '188' : '160';
  try {
    return globalThis.localStorage?.getItem(key) === '188' ? '188' : '160';
  } catch {
    return '160';
  }
}

export const threeRevision = readThreeRevision();

export function meshWorkerName(region) {
  return 'atc-mesh-' + region + (threeRevision === '188' ? ':r188' : '');
}

export function saveThreeRevision(revision) {
  if (revision !== '160' && revision !== '188') return false;
  try {
    localStorage.setItem(key, revision);
    return localStorage.getItem(key) === revision;
  } catch {
    return false;
  }
}
