import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, hashPassword, verifyPassword } from './db.js';

const PUBLIC_USER = 'id, name, headline, location, about, avatar, color';
const GIG_KINDS = ['Cat Sitting', 'Adoption', 'Volunteer', 'Playdate', 'Grooming', 'Other'];

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0])
  );
}

function text(value, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function createApp(db) {
  const app = express();
  app.use(express.json());
  app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

  const q = (sql) => db.prepare(sql);

  function startSession(res, userId) {
    const token = randomBytes(24).toString('hex');
    q('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId);
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 864e5 });
  }

  app.use((req, _res, next) => {
    const token = parseCookies(req.headers.cookie).session;
    req.user = token
      ? q(`SELECT ${PUBLIC_USER.split(', ').map((c) => 'u.' + c).join(', ')}
           FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token)
      : undefined;
    next();
  });

  const auth = (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: 'Please sign in' });

  function connectionStatus(me, other) {
    if (me === other) return 'self';
    const row = q(
      `SELECT requester_id, status FROM connections
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`
    ).get(me, other, other, me);
    if (!row) return 'none';
    if (row.status === 'accepted') return 'connected';
    return row.requester_id === me ? 'pending_sent' : 'pending_received';
  }

  function connectedIds(userId) {
    return q(
      `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id
       FROM connections WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`
    ).all(userId, userId, userId).map((r) => r.id);
  }

  function catsFor(ownerId, viewerId) {
    const cats = q('SELECT * FROM cats WHERE owner_id = ? ORDER BY id').all(ownerId);
    const skills = q(
      `SELECT s.id, s.name, COUNT(e.user_id) AS endorsements,
              MAX(e.user_id = ?) AS endorsed_by_me
       FROM cat_skills s LEFT JOIN endorsements e ON e.skill_id = s.id
       WHERE s.cat_id = ? GROUP BY s.id ORDER BY endorsements DESC, s.id`
    );
    return cats.map((c) => ({
      ...c,
      skills: skills.all(viewerId, c.id).map((s) => ({ ...s, endorsed_by_me: !!s.endorsed_by_me })),
    }));
  }

  function hydratePosts(rows, viewerId) {
    const comments = q(
      `SELECT c.id, c.body, c.created_at, u.id AS user_id, u.name, u.avatar, u.color
       FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id`
    );
    return rows.map((p) => ({
      ...p,
      purred_by_me: !!p.purred_by_me,
      comments: comments.all(p.id),
    }));
  }

  const POST_SELECT = `
    SELECT p.id, p.body, p.created_at, p.user_id, u.name, u.headline, u.avatar, u.color,
           c.id AS cat_id, c.name AS cat_name, c.avatar AS cat_avatar,
           (SELECT COUNT(*) FROM purrs WHERE post_id = p.id) AS purrs,
           EXISTS (SELECT 1 FROM purrs WHERE post_id = p.id AND user_id = ?) AS purred_by_me
    FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN cats c ON c.id = p.cat_id`;

  // --- Auth ---
  app.post('/api/signup', (req, res) => {
    const name = text(req.body.name, 80);
    const email = text(req.body.email, 120).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!name || !email.includes('@') || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and a 6+ character password are required' });
    }
    if (q('SELECT 1 FROM users WHERE email = ?').get(email)) {
      return res.status(409).json({ error: 'That email is already registered' });
    }
    const { lastInsertRowid } = q(
      'INSERT INTO users (name, email, password_hash, headline) VALUES (?, ?, ?, ?)'
    ).run(name, email, hashPassword(password), 'Cat Owner');
    startSession(res, Number(lastInsertRowid));
    res.status(201).json(q(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(lastInsertRowid));
  });

  app.post('/api/login', (req, res) => {
    const email = text(req.body.email, 120).toLowerCase();
    const user = q('SELECT id, password_hash FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(String(req.body.password ?? ''), user.password_hash)) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }
    startSession(res, user.id);
    res.json(q(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(user.id));
  });

  app.post('/api/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie).session;
    if (token) q('DELETE FROM sessions WHERE token = ?').run(token);
    res.clearCookie('session').json({ ok: true });
  });

  app.get('/api/me', (req, res) => res.json(req.user ?? null));

  app.put('/api/me', auth, (req, res) => {
    const { headline, location, about, avatar } = req.body;
    q('UPDATE users SET headline = ?, location = ?, about = ?, avatar = ? WHERE id = ?').run(
      text(headline, 200), text(location, 100), text(about), text(avatar, 8) || '🧑', req.user.id
    );
    res.json(q(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(req.user.id));
  });

  // --- Profiles & search ---
  app.get('/api/users/:id', auth, (req, res) => {
    const id = Number(req.params.id);
    const user = q(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      ...user,
      connection: connectionStatus(req.user.id, id),
      connection_count: connectedIds(id).length,
      cats: catsFor(id, req.user.id),
      posts: hydratePosts(
        q(`${POST_SELECT} WHERE p.user_id = ? ORDER BY p.created_at DESC`).all(req.user.id, id),
        req.user.id
      ),
    });
  });

  app.get('/api/search', auth, (req, res) => {
    const term = `%${text(req.query.q, 100)}%`;
    res.json({
      users: q(
        `SELECT ${PUBLIC_USER} FROM users WHERE name LIKE ? OR headline LIKE ? OR location LIKE ? LIMIT 20`
      ).all(term, term, term),
      cats: q(
        `SELECT c.id, c.name, c.breed, c.title, c.avatar, c.owner_id, u.name AS owner_name
         FROM cats c JOIN users u ON u.id = c.owner_id
         WHERE c.name LIKE ? OR c.breed LIKE ? OR c.title LIKE ? LIMIT 20`
      ).all(term, term, term),
    });
  });

  // --- Cats & skills ---
  app.post('/api/cats', auth, (req, res) => {
    const name = text(req.body.name, 60);
    if (!name) return res.status(400).json({ error: 'Your cat needs a name' });
    const { lastInsertRowid } = q(
      'INSERT INTO cats (owner_id, name, breed, age, title, bio, avatar) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      req.user.id, name, text(req.body.breed, 60), text(req.body.age, 30),
      text(req.body.title, 100), text(req.body.bio, 500), text(req.body.avatar, 8) || '🐱'
    );
    res.status(201).json(q('SELECT * FROM cats WHERE id = ?').get(lastInsertRowid));
  });

  app.delete('/api/cats/:id', auth, (req, res) => {
    const { changes } = q('DELETE FROM cats WHERE id = ? AND owner_id = ?').run(Number(req.params.id), req.user.id);
    res.status(changes ? 200 : 404).json({ ok: !!changes });
  });

  app.post('/api/cats/:id/skills', auth, (req, res) => {
    const cat = q('SELECT id FROM cats WHERE id = ? AND owner_id = ?').get(Number(req.params.id), req.user.id);
    const name = text(req.body.name, 50);
    if (!cat) return res.status(404).json({ error: 'Cat not found' });
    if (!name) return res.status(400).json({ error: 'Skill name required' });
    q('INSERT OR IGNORE INTO cat_skills (cat_id, name) VALUES (?, ?)').run(cat.id, name);
    res.status(201).json({ ok: true });
  });

  app.post('/api/skills/:id/endorse', auth, (req, res) => {
    const skill = q(
      'SELECT s.id, c.owner_id FROM cat_skills s JOIN cats c ON c.id = s.cat_id WHERE s.id = ?'
    ).get(Number(req.params.id));
    if (!skill) return res.status(404).json({ error: 'Skill not found' });
    if (skill.owner_id === req.user.id) return res.status(400).json({ error: "You can't endorse your own cat" });
    const removed = q('DELETE FROM endorsements WHERE skill_id = ? AND user_id = ?').run(skill.id, req.user.id).changes;
    if (!removed) q('INSERT INTO endorsements (skill_id, user_id) VALUES (?, ?)').run(skill.id, req.user.id);
    res.json({ endorsed: !removed });
  });

  // --- Feed ---
  app.get('/api/feed', auth, (req, res) => {
    const rows = q(`${POST_SELECT} ORDER BY p.created_at DESC, p.id DESC LIMIT 50`).all(req.user.id);
    res.json(hydratePosts(rows, req.user.id));
  });

  app.post('/api/posts', auth, (req, res) => {
    const body = text(req.body.body, 3000);
    if (!body) return res.status(400).json({ error: 'Post cannot be empty' });
    const catId = req.body.cat_id
      ? q('SELECT id FROM cats WHERE id = ? AND owner_id = ?').get(Number(req.body.cat_id), req.user.id)?.id ?? null
      : null;
    const { lastInsertRowid } = q('INSERT INTO posts (user_id, cat_id, body) VALUES (?, ?, ?)').run(req.user.id, catId, body);
    res.status(201).json(hydratePosts([q(`${POST_SELECT} WHERE p.id = ?`).get(req.user.id, lastInsertRowid)], req.user.id)[0]);
  });

  app.delete('/api/posts/:id', auth, (req, res) => {
    const { changes } = q('DELETE FROM posts WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    res.status(changes ? 200 : 404).json({ ok: !!changes });
  });

  app.post('/api/posts/:id/purr', auth, (req, res) => {
    const postId = Number(req.params.id);
    if (!q('SELECT 1 FROM posts WHERE id = ?').get(postId)) return res.status(404).json({ error: 'Post not found' });
    const removed = q('DELETE FROM purrs WHERE post_id = ? AND user_id = ?').run(postId, req.user.id).changes;
    if (!removed) q('INSERT INTO purrs (post_id, user_id) VALUES (?, ?)').run(postId, req.user.id);
    const { n } = q('SELECT COUNT(*) AS n FROM purrs WHERE post_id = ?').get(postId);
    res.json({ purred: !removed, purrs: n });
  });

  app.post('/api/posts/:id/comments', auth, (req, res) => {
    const postId = Number(req.params.id);
    const body = text(req.body.body, 1000);
    if (!q('SELECT 1 FROM posts WHERE id = ?').get(postId)) return res.status(404).json({ error: 'Post not found' });
    if (!body) return res.status(400).json({ error: 'Comment cannot be empty' });
    q('INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)').run(postId, req.user.id, body);
    res.status(201).json({ ok: true });
  });

  // --- Network ---
  app.get('/api/network', auth, (req, res) => {
    const me = req.user.id;
    const ids = connectedIds(me);
    const byIds = (list) =>
      list.length ? q(`SELECT ${PUBLIC_USER} FROM users WHERE id IN (${list.map(() => '?').join(',')})`).all(...list) : [];
    const incoming = q(
      `SELECT ${PUBLIC_USER.split(', ').map((c) => 'u.' + c).join(', ')} FROM connections c
       JOIN users u ON u.id = c.requester_id WHERE c.addressee_id = ? AND c.status = 'pending'`
    ).all(me);
    const suggestions = q(
      `SELECT ${PUBLIC_USER} FROM users WHERE id != ? AND id NOT IN (
         SELECT addressee_id FROM connections WHERE requester_id = ?
         UNION SELECT requester_id FROM connections WHERE addressee_id = ?
       ) LIMIT 12`
    ).all(me, me, me);
    res.json({ connections: byIds(ids), incoming, suggestions });
  });

  app.post('/api/connections/:userId', auth, (req, res) => {
    const me = req.user.id;
    const other = Number(req.params.userId);
    if (other === me || !q('SELECT 1 FROM users WHERE id = ?').get(other)) {
      return res.status(400).json({ error: 'Invalid user' });
    }
    const status = connectionStatus(me, other);
    if (status === 'none') {
      q('INSERT INTO connections (requester_id, addressee_id) VALUES (?, ?)').run(me, other);
    } else if (status === 'pending_received') {
      q("UPDATE connections SET status = 'accepted' WHERE requester_id = ? AND addressee_id = ?").run(other, me);
    }
    res.json({ connection: connectionStatus(me, other) });
  });

  app.delete('/api/connections/:userId', auth, (req, res) => {
    const me = req.user.id;
    const other = Number(req.params.userId);
    q(
      `DELETE FROM connections WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`
    ).run(me, other, other, me);
    res.json({ connection: 'none' });
  });

  // --- Gigs ---
  app.get('/api/gigs', auth, (req, res) => {
    const kind = text(req.query.kind, 30);
    const gigs = q(
      `SELECT g.*, u.name AS poster_name, u.avatar AS poster_avatar, u.color AS poster_color,
              (SELECT COUNT(*) FROM applications WHERE gig_id = g.id) AS applicant_count,
              EXISTS (SELECT 1 FROM applications WHERE gig_id = g.id AND user_id = ?) AS applied_by_me
       FROM gigs g JOIN users u ON u.id = g.poster_id
       WHERE (? = '' OR g.kind = ?) ORDER BY g.created_at DESC, g.id DESC`
    ).all(req.user.id, kind, kind);
    const applicants = q(
      `SELECT u.id, u.name, u.avatar, u.color, u.headline, a.note FROM applications a
       JOIN users u ON u.id = a.user_id WHERE a.gig_id = ? ORDER BY a.created_at`
    );
    res.json({
      kinds: GIG_KINDS,
      gigs: gigs.map((g) => ({
        ...g,
        applied_by_me: !!g.applied_by_me,
        applicants: g.poster_id === req.user.id ? applicants.all(g.id) : undefined,
      })),
    });
  });

  app.post('/api/gigs', auth, (req, res) => {
    const title = text(req.body.title, 120);
    const kind = GIG_KINDS.includes(req.body.kind) ? req.body.kind : 'Other';
    if (!title) return res.status(400).json({ error: 'Title required' });
    const { lastInsertRowid } = q(
      'INSERT INTO gigs (poster_id, title, kind, location, pay, description) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(req.user.id, title, kind, text(req.body.location, 100), text(req.body.pay, 60), text(req.body.description));
    res.status(201).json(q('SELECT * FROM gigs WHERE id = ?').get(lastInsertRowid));
  });

  app.post('/api/gigs/:id/apply', auth, (req, res) => {
    const gig = q('SELECT id, poster_id FROM gigs WHERE id = ?').get(Number(req.params.id));
    if (!gig) return res.status(404).json({ error: 'Gig not found' });
    if (gig.poster_id === req.user.id) return res.status(400).json({ error: "You can't apply to your own gig" });
    q('INSERT OR IGNORE INTO applications (gig_id, user_id, note) VALUES (?, ?, ?)').run(gig.id, req.user.id, text(req.body.note, 500));
    res.status(201).json({ ok: true });
  });

  app.delete('/api/gigs/:id', auth, (req, res) => {
    const { changes } = q('DELETE FROM gigs WHERE id = ? AND poster_id = ?').run(Number(req.params.id), req.user.id);
    res.status(changes ? 200 : 404).json({ ok: !!changes });
  });

  // --- Messages ---
  app.get('/api/messages', auth, (req, res) => {
    const me = req.user.id;
    res.json(
      q(
        `SELECT u.id, u.name, u.avatar, u.color, m.body AS last_body, m.created_at AS last_at
         FROM messages m
         JOIN users u ON u.id = CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END
         WHERE m.id IN (
           SELECT MAX(id) FROM messages WHERE sender_id = ? OR recipient_id = ?
           GROUP BY CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END
         ) ORDER BY m.id DESC`
      ).all(me, me, me, me)
    );
  });

  app.get('/api/messages/:userId', auth, (req, res) => {
    const me = req.user.id;
    const other = Number(req.params.userId);
    const user = q(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(other);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const messages = q(
      `SELECT id, sender_id, body, created_at FROM messages
       WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?) ORDER BY id`
    ).all(me, other, other, me);
    res.json({ user, messages });
  });

  app.post('/api/messages/:userId', auth, (req, res) => {
    const other = Number(req.params.userId);
    const body = text(req.body.body, 2000);
    if (other === req.user.id || !q('SELECT 1 FROM users WHERE id = ?').get(other)) {
      return res.status(400).json({ error: 'Invalid recipient' });
    }
    if (!body) return res.status(400).json({ error: 'Message cannot be empty' });
    q('INSERT INTO messages (sender_id, recipient_id, body) VALUES (?, ?, ?)').run(req.user.id, other, body);
    res.status(201).json({ ok: true });
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3100;
  createApp(openDb(process.env.DB_PATH)).listen(port, () => {
    console.log(`LinkedCat running at http://localhost:${port}`);
  });
}
