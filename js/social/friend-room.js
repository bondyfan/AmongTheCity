// Only the existing multiplayer room supplies the roster. Positions never
// enter this module. The maps supply their own, region-filtered peer points.
export function makeFriendRoom() {
  let owner = null, online = false, members = [], session;
  const listeners = new Set(), marks = new Set(), tags = new Map(), duplicates = new Set();
  function refresh() {
    marks.clear();
    tags.clear();
    duplicates.clear();
    const active = online && !!owner && owner === session?.uid;
    const people = active ? members : [];
    // Tags are for display only. Derive them once per roster change and use
    // enough characters to disambiguate across all lists, even on a collision.
    const ids = new Set(people.map(p => p.uid));
    const visible = new Set(ids);
    if (session?.connected) {
      for (const list of [session.friends, session.incoming, session.outgoing])
        for (const p of list) visible.add(p.uid);
    }
    const all = [...visible];
    for (const uid of all) {
      let n = 4;
      while (n < uid.length && all.some(id => id !== uid && id.slice(-n) === uid.slice(-n))) n++;
      tags.set(uid, '#' + uid.slice(-n));
    }
    for (const p of people) {
      if (people.some(q => q.uid !== p.uid && q.name === p.name)) duplicates.add(p.uid);
    }
    if (active && session.connected) {
      for (const p of session.friends) {
        if (p.online && ids.has(p.uid)) marks.add(p.uid);
      }
    }
    room.active = active;
    room.players = people;
    for (const fn of listeners) fn();
  }
  const room = {
    active:false, players:[],
    marked:uid => marks.has(uid),
    tag:uid => tags.get(uid),
    mapName:(uid, name) => duplicates.has(uid) ? name + ' ' + tags.get(uid) : name,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    self(uid) {
      if (owner && uid !== owner) members = [];
      owner = uid;
      refresh();
    },
    social(state) { session = state; refresh(); },
    status(change) {
      if ('online' in change) online = !!change.online;
      if (!online) members = [];
      else if (Array.isArray(change.names)) {
        members = change.names.filter(p => typeof p?.uid === 'string' && p.uid)
          .map(({uid,name,color}) => ({uid,name,color}));
      }
      refresh();
    },
  };
  return room;
}

export const friendRoom = makeFriendRoom();
