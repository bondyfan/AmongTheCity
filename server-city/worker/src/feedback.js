import { isCategory, proposal } from '../../../js/premium/feedback/model.js';

const pageSize = 20;
const day = 86400000;
const publicId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Only these validated fields cross from the private profile to SocialHub.
// In particular, neither a client uid nor a Premium flag is passed through.
export function feedbackCommand(data) {
  const { op, filter = 'all', page = 1, id, liked } = data;
  if (filter !== 'all' && !isCategory(filter)) return null;
  if (op === 'list' && Number.isSafeInteger(page) && page > 0) return { op, filter, page };
  if (op === 'like' && typeof id === 'string' && publicId.test(id) && typeof liked === 'boolean')
    return { op, filter, id, liked };
  if (op === 'create') {
    const post = proposal(data);
    if (post) return { op, filter:filter === post.category ? filter : 'all', ...post };
  }
  return null;
}

// Keep votes in the same SQLite object as account erasure. The unique pair
// is authoritative. Triggers keep both ranking indexes current on every
// path, including a retry or the deletion of a voter.
export class FeedbackBoard {
  constructor(storage) {
    this.storage = storage;
    this.sql = storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS feedback_posts(
        id TEXT PRIMARY KEY, author TEXT NOT NULL, category TEXT NOT NULL,
        title TEXT NOT NULL, description TEXT NOT NULL, created INTEGER NOT NULL,
        votes INTEGER NOT NULL DEFAULT 0 CHECK(votes >= 0));
      CREATE INDEX IF NOT EXISTS feedback_author ON feedback_posts(author, created DESC);
      CREATE INDEX IF NOT EXISTS feedback_rank ON feedback_posts(votes DESC, created DESC, id DESC);
      CREATE INDEX IF NOT EXISTS feedback_kind ON feedback_posts(category, votes DESC, created DESC, id DESC);
      CREATE TABLE IF NOT EXISTS feedback_likes(
        post TEXT NOT NULL REFERENCES feedback_posts(id) ON DELETE CASCADE,
        voter TEXT NOT NULL, PRIMARY KEY(post, voter));
      CREATE INDEX IF NOT EXISTS feedback_voter ON feedback_likes(voter);
      CREATE TRIGGER IF NOT EXISTS feedback_added AFTER INSERT ON feedback_likes BEGIN
        UPDATE feedback_posts SET votes=votes+1 WHERE id=NEW.post;
      END;
      CREATE TRIGGER IF NOT EXISTS feedback_removed AFTER DELETE ON feedback_likes BEGIN
        UPDATE feedback_posts SET votes=votes-1 WHERE id=OLD.post;
      END;`);
  }

  erase(uid) {
    this.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM feedback_likes WHERE voter=?', uid);
      this.sql.exec('DELETE FROM feedback_posts WHERE author=?', uid);
    });
  }

  run(uid, command) {
    if (command.op === 'list') return this.list(uid, command.filter, command.page);
    return this.storage.transactionSync(() => {
      const { op, filter, category, title, description, liked } = command;
      let id = command.id;
      if (op === 'create') {
        const now = Date.now();
        const recent = this.sql.exec(`SELECT id, created, category, title, description
          FROM feedback_posts WHERE author=? AND created>? ORDER BY created DESC LIMIT 5`, uid, now-day).toArray();
        // Replaying the same submission after a lost response returns the existing post.
        const same = recent.find(row => row.category === category && row.title === title && row.description === description);
        if (same) id = same.id;
        else {
          if (recent.length >= 5 || recent[0]?.created > now-60000) return { status:429 };
          id = crypto.randomUUID();
          this.sql.exec(`INSERT INTO feedback_posts(id,author,category,title,description,created)
            VALUES(?,?,?,?,?,?)`, id, uid, category, title, description, now);
        }
      } else {
        const post = this.sql.exec('SELECT category FROM feedback_posts WHERE id=?', id).toArray()[0];
        if (!post || (filter !== 'all' && post.category !== filter)) return { status:404 };
        if (liked) this.sql.exec('INSERT OR IGNORE INTO feedback_likes(post,voter) VALUES(?,?)', id, uid);
        else this.sql.exec('DELETE FROM feedback_likes WHERE post=? AND voter=?', id, uid);
      }
      return this.list(uid, filter, 1, id);
    });
  }

  // Return the page containing a newly posted or re-ranked suggestion.
  // Never send the author, voter list or a profile-derived identifier.
  list(uid, filter, page, changed) {
    const where = filter === 'all' ? '1' : 'category=?';
    const args = filter === 'all' ? [] : [filter];
    if (changed) {
      const { n } = this.sql.exec(`SELECT count(*) AS n FROM feedback_posts WHERE ${where}
        AND (votes,created,id) > (SELECT votes,created,id FROM feedback_posts WHERE id=?)`, ...args, changed).one();
      page = 1 + Math.floor(n / pageSize);
    }
    const { total } = this.sql.exec(`SELECT count(*) AS total FROM feedback_posts WHERE ${where}`, ...args).one();
    const pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    const rows = this.sql.exec(`SELECT id, category, title, description, votes, created,
        EXISTS(SELECT 1 FROM feedback_likes WHERE post=feedback_posts.id AND voter=?) AS liked
      FROM feedback_posts WHERE ${where} ORDER BY votes DESC, created DESC, id DESC LIMIT ? OFFSET ?`,
      uid, ...args, pageSize, (page-1)*pageSize).toArray();
    const items = rows.map(row => ({ ...row, liked:!!row.liked }));
    return { status:200, items, page, pages, total, filter, changed };
  }
}
