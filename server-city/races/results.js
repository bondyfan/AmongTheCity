import { LIMIT, validId, validName, validTrace } from './course.js';

const DAY = 86400000;
// Both modes use the same start ticket. Allow preparation, the longest
// countdown (including network margin), and the previous upload allowance.
export const TICKET_TTL = LIMIT + 90000 + 36000 + 60000;
export const RETENTION = 30 * DAY;
export function setup(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS starts (ticket TEXT PRIMARY KEY, rider TEXT NOT NULL, started INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS start_age ON starts(started);
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, attempt TEXT UNIQUE NOT NULL, rider TEXT NOT NULL, name TEXT NOT NULL,
      ms INTEGER NOT NULL, created INTEGER NOT NULL, trace TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS runs_age ON runs(created);
    CREATE INDEX IF NOT EXISTS personal ON runs(rider,ms,created,id);
    CREATE INDEX IF NOT EXISTS ranking ON runs(ms,created,id);`);
}

export function prune(sql, now) {
  sql.exec('DELETE FROM starts WHERE started < ?', now - TICKET_TTL);
  sql.exec('DELETE FROM runs WHERE created < ?', now - RETENTION);
}

// Keep links to individual attempts stable even when the same driver improves.
export function results(sql, action, input, now) {
  const { rider, name, ticket, trace, id } = input;
  const first = (query,...args) => sql.exec(query,...args).toArray()[0];
  const cutoff = now - RETENTION;
  if (action === 'replay') {
    if (!validId(id)) return {error:400};
    // A link identifies one attempt. Look up its owner's current 30-day
    // record in the same snapshot without returning the private rider key.
    const run = first(`SELECT id,name,ms,trace,
      (SELECT MIN(ms) FROM runs WHERE rider=r.rider AND created>=?) AS bestMs
      FROM runs AS r WHERE id=? AND created>=?`,cutoff,id,cutoff);
    return run ? {...run,trace:JSON.parse(run.trace)} : {error:404};
  }
  if (!validId(rider)) return {error:400};
  if (action === 'start') {
    const key = crypto.randomUUID();
    sql.exec('INSERT INTO starts VALUES(?,?,?)',key,rider,now);
    return {ticket:key};
  }
  let runId;
  if (action === 'finish') {
    if (!validName(name) || !validId(ticket) || !validTrace(trace)) return {error:422};
    const start = first('SELECT started FROM starts WHERE ticket=? AND rider=?',ticket,rider);
    const ms = trace.at(-1)[0];
    const encoded = JSON.stringify(trace);
    if (!start) {
      // The response can be lost after the finish committed. Answer only an
      // identical retry, without inserting a second result or changing its age.
      const saved = first('SELECT id,name,trace FROM runs WHERE attempt=? AND rider=? AND created>=?',ticket,rider,cutoff);
      if (!saved || saved.name!==name || saved.trace!==encoded) return {error:409};
      runId = saved.id;
    } else {
      if (now - start.started < ms || now - start.started > TICKET_TTL) return {error:409};
      runId = crypto.randomUUID();
      sql.exec('DELETE FROM starts WHERE ticket=?',ticket);
      sql.exec('INSERT INTO runs VALUES(?,?,?,?,?,?,?)',runId,ticket,rider,name,ms,now,encoded);
    }
  } else if (action !== 'board') return {error:404};
  const top = sql.exec(`SELECT id,name,ms FROM runs AS r WHERE created>=? AND
    id=(SELECT id FROM runs WHERE rider=r.rider AND created>=? ORDER BY ms,created,id LIMIT 1)
    ORDER BY ms,created,id LIMIT 20`,cutoff,cutoff).toArray();
  const best = first('SELECT id,name,ms FROM runs WHERE rider=? AND created>=? ORDER BY ms,created,id LIMIT 1',rider,cutoff);
  if (best) best.rank = 1 + first('SELECT count(DISTINCT rider) AS n FROM runs WHERE created>=? AND ms<?',cutoff,best.ms).n;
  // Only accepted finishes enter runs. Use the same sliding window even
  // between cleanup alarms, independently of the size of the podium.
  const finisherCount = first('SELECT COUNT(DISTINCT rider) AS n FROM runs WHERE created>=?',cutoff).n;
  return {top,best:best || null,runId,finisherCount};
}
