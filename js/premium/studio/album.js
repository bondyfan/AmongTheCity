// Keep thumbnails separate from originals. Browsing an album must not pull
// tens of megabytes of recordings into memory. Both stores commit together.
const DB = 'atc-studio-v1';
const META = 'shots', FILES = 'originals';
export const LIMIT = 36;
export const MAX_BYTES = 64 * 1024 * 1024;
export const MAX_FILE = 8 * 1024 * 1024;
const MAX_POSTER = 512 * 1024;
function session(ctx) {
  const key = !ctx.signal?.aborted && ctx.profileKey?.();
  return typeof key === 'string' && key.length ? key : null;
}
const validId = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    let blocked = false;
    req.onupgradeneeded = () => {
      req.result.createObjectStore(META, { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner');
      req.result.createObjectStore(FILES);
    };
    req.onblocked = () => { blocked = true; reject(Error('blocked')); };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Requests are chained inside IDB callbacks so Safari cannot auto-commit
// between a capacity check and insertion, even when two tabs take a photo.
async function transaction(ctx, owner, mode, run) {
  if (!owner || session(ctx) !== owner) throw Error('profile');
  const db = await open();
  try {
    if (session(ctx) !== owner) throw Error('profile');
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([META, FILES], mode);
      let result, failure;
      const fail = error => {
        failure = error;
        tx.abort();
      };
      tx.oncomplete = () => session(ctx) === owner ? resolve(result) : reject(Error('profile'));
      tx.onabort = () => reject(failure || tx.error || Error('aborted'));
      const read = (req, next) => {
        req.onsuccess = () => {
          try {
            if (session(ctx) !== owner) throw Error('profile');
            result = next(req.result);
          } catch (error) { fail(error); }
        };
      };
      try { run(tx.objectStore(META), tx.objectStore(FILES), read); }
      catch (error) { fail(error); }
    });
  } finally { db.close(); }
}

function jpeg(file, max) {
  return file instanceof Blob && file.size > 0 && file.size <= max && file.type === 'image/jpeg';
}

function validFile(kind, file) {
  if (kind === 'photo') return jpeg(file, MAX_FILE);
  return kind === 'video' && file instanceof Blob && file.size > 0 && file.size <= MAX_FILE &&
    ['video/mp4', 'video/webm'].includes(file.type);
}

function metadata(row, owner) {
  if (!row || row.owner !== owner || !validId(row.id) || !jpeg(row.poster, MAX_POSTER) ||
      !['photo', 'video'].includes(row.kind) || !Number.isSafeInteger(row.createdAt) ||
      ![row.width, row.height].every(n => Number.isInteger(n) && n > 0 && n <= 1920) ||
      !Number.isInteger(row.bytes) || row.bytes <= 0 || row.bytes > MAX_FILE + MAX_POSTER) return null;
  const { id, createdAt, width, height, bytes, kind, poster } = row;
  const title = (kind === 'photo' ? 'Fotka' : 'Video') + ' · ' + new Date(createdAt).toLocaleString('cs-CZ');
  return { id, createdAt, width, height, bytes, kind, poster, title };
}

export async function listShots(ctx) {
  const owner = session(ctx);
  if (!owner) return [];
  return transaction(ctx, owner, 'readonly', (meta, files, read) => {
    read(meta.index('owner').getAll(owner, LIMIT), rows => rows.map(row => metadata(row, owner))
      .filter(Boolean).sort((a, b) => b.createdAt - a.createdAt));
  });
}

export async function listPhotos(ctx) {
  return (await listShots(ctx)).filter(row => row.kind === 'photo')
    .map(({ id, createdAt, width, height, title }) => ({ id, createdAt, width, height, title }));
}

export async function getPhoto(ctx, id) {
  const owner = session(ctx);
  if (!owner || !validId(id)) return null;
  return transaction(ctx, owner, 'readonly', (meta, files, read) => {
    read(meta.get([owner, id]), row => {
      const item = metadata(row, owner);
      return item?.kind === 'photo' ? item.poster : null;
    });
  });
}

export async function original(ctx, item) {
  const owner = session(ctx);
  if (!owner || !validId(item.id)) return null;
  return transaction(ctx, owner, 'readonly', (meta, files, read) => {
    read(files.get([owner, item.id]), file => validFile(item.kind, file) ? file : null);
  });
}

function notify() {
  globalThis.window?.dispatchEvent(new CustomEvent('atc:album-change'));
}

export async function saveShot(ctx, owner, { file, poster, kind, width, height }) {
  if (!validFile(kind, file) || !jpeg(poster, MAX_POSTER)) throw Error('format');
  const id = crypto.randomUUID();
  const bytes = file.size + poster.size;
  const row = { owner, id, createdAt: Date.now(), kind, width, height, poster, bytes };
  if (!metadata(row, owner)) throw Error('metadata');
  await transaction(ctx, owner, 'readwrite', (meta, files, read) => {
    read(meta.index('owner').getAll(owner, LIMIT), rows => {
      if (rows.length >= LIMIT || rows.reduce((n, r) => n + (metadata(r, owner)?.bytes ?? MAX_BYTES), bytes) > MAX_BYTES)
        throw Error('full');
      meta.add(row);
      files.add(file, [owner, id]);
    });
  });
  notify();
  return id;
}

export async function deleteShot(ctx, owner, id) {
  if (!validId(id)) throw Error('id');
  await transaction(ctx, owner, 'readwrite', (meta, files) => {
    meta.delete([owner, id]);
    files.delete([owner, id]);
  });
  notify();
}
