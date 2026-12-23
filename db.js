import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = scryptSync(password, salt, 64);
  return timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  headline TEXT DEFAULT '',
  location TEXT DEFAULT '',
  about TEXT DEFAULT '',
  avatar TEXT DEFAULT '🧑',
  color TEXT DEFAULT '#0a66c2',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cats (
  id INTEGER PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  breed TEXT DEFAULT '',
  age TEXT DEFAULT '',
  title TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  avatar TEXT DEFAULT '🐱'
);
CREATE TABLE IF NOT EXISTS cat_skills (
  id INTEGER PRIMARY KEY,
  cat_id INTEGER NOT NULL REFERENCES cats(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  UNIQUE (cat_id, name)
);
CREATE TABLE IF NOT EXISTS endorsements (
  skill_id INTEGER NOT NULL REFERENCES cat_skills(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (skill_id, user_id)
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cat_id INTEGER REFERENCES cats(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS purrs (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS connections (
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (requester_id, addressee_id)
);
CREATE TABLE IF NOT EXISTS gigs (
  id INTEGER PRIMARY KEY,
  poster_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  location TEXT DEFAULT '',
  pay TEXT DEFAULT '',
  description TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS applications (
  gig_id INTEGER NOT NULL REFERENCES gigs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (gig_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
`;

export function openDb(path = 'linkedcat.db') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n === 0) seed(db);
  return db;
}

function seed(db) {
  const password = hashPassword('meow1234');
  const addUser = db.prepare(
    `INSERT INTO users (name, email, password_hash, headline, location, about, avatar, color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const addCat = db.prepare(
    'INSERT INTO cats (owner_id, name, breed, age, title, bio, avatar) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const addSkill = db.prepare('INSERT INTO cat_skills (cat_id, name) VALUES (?, ?)');
  const addPost = db.prepare(
    "INSERT INTO posts (user_id, cat_id, body, created_at) VALUES (?, ?, ?, datetime('now', ?))"
  );
  const addConn = db.prepare(
    'INSERT INTO connections (requester_id, addressee_id, status) VALUES (?, ?, ?)'
  );
  const addGig = db.prepare(
    'INSERT INTO gigs (poster_id, title, kind, location, pay, description) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const users = [
    ['Maya Okafor', 'maya@example.com', 'Chief Can Opener at Home Inc. | 3x Foster Parent', 'Portland, OR',
      'Fostered 40+ kittens. Ask me about bottle feeding schedules and how to introduce a new cat to a grumpy senior.', '👩🏾', '#b24020'],
    ['Diego Ramírez', 'diego@example.com', 'Litter Box Logistics Specialist | Maine Coon Enthusiast', 'Austin, TX',
      'Software engineer by day, staff to two very large Maine Coons by night.', '🧔🏻', '#5f3dc4'],
    ['Priya Shah', 'priya@example.com', 'Certified Cat Behaviorist | Helping cats and humans get along', 'Chicago, IL',
      'I help families solve scratching, spraying, and 3am zoomies. Positive reinforcement only.', '👩🏽', '#087f5b'],
    ['Sam Lee', 'sam@example.com', 'Professional Cat Sitter | 10 years, 0 escapes', 'Seattle, WA',
      'Insured, bonded, and fluent in slow blinks.', '🧑🏻', '#e67700'],
  ];
  const ids = users.map((u) => Number(addUser.run(u[0], u[1], password, ...u.slice(2)).lastInsertRowid));

  const cats = [
    [ids[0], 'Biscuit', 'Domestic Shorthair', '7 years', 'Senior Foster Mentor', 'Teaches kittens the ropes. Strict but fair.', '🐈', ['Kitten Supervision', 'Napping', 'Judgmental Staring']],
    [ids[0], 'Pepper', 'Tuxedo', '2 years', 'Junior Zoomies Associate', 'Former foster. Failed adoption on purpose.', '🐈‍⬛', ['Counter Surfing', 'Zoomies']],
    [ids[1], 'Thor', 'Maine Coon', '5 years', 'Head of Floor Coverage', '22 lbs of pure diplomacy.', '🦁', ['Shedding at Scale', 'Gentle Giant Relations', 'Napping']],
    [ids[2], 'Miso', 'Siamese', '4 years', 'VP of Vocal Communications', 'Will tell you exactly how she feels. Loudly.', '😺', ['Public Speaking', 'Breakfast Reminders']],
    [ids[3], 'Waffles', 'Orange Tabby', '3 years', 'Chaos Engineer', 'Shares one brain cell with every other orange cat.', '😼', ['Box Testing', 'Knocking Things Off Tables']],
  ];
  for (const [owner, name, breed, age, title, bio, avatar, skills] of cats) {
    const catId = Number(addCat.run(owner, name, breed, age, title, bio, avatar).lastInsertRowid);
    for (const s of skills) addSkill.run(catId, s);
  }

  addPost.run(ids[0], 1, "I'm thrilled to announce that Biscuit has been promoted to Senior Foster Mentor after successfully raising his 12th litter of kittens. Couldn't be prouder. #FosterLife", '-2 hours');
  addPost.run(ids[1], 3, 'Thor weighed in at 22 lbs at the vet today. The vet said "big boned." I said "yes." Agree?', '-5 hours');
  addPost.run(ids[2], null, 'Behavior tip: if your cat scratches the couch, put a sturdy scratching post *right next to* the couch first. Move it gradually. Location matters more than material.', '-1 day');
  addPost.run(ids[3], 5, 'Waffles knocked over 3 glasses this week. Real growth from last week (7). Proud of the progress. 📈', '-2 days');

  addConn.run(ids[0], ids[1], 'accepted');
  addConn.run(ids[0], ids[2], 'accepted');
  addConn.run(ids[3], ids[0], 'pending');

  addGig.run(ids[0], 'Weekend Cat Sitter Needed', 'Cat Sitting', 'Portland, OR', '$40/day',
    'Two cats, one shy. Need someone for Nov 15-17. Medication experience a plus.');
  addGig.run(ids[2], 'Volunteer Foster Coordinator', 'Volunteer', 'Chicago, IL', 'Volunteer',
    'Help our rescue match foster homes with kittens this winter.');
  addGig.run(ids[1], 'Looking for a Maine Coon playdate', 'Playdate', 'Austin, TX', 'Snacks provided',
    'Thor is bored. Seeking a large, calm cat for supervised hangouts.');
  addGig.run(ids[3], 'Adopt: Bonded pair of seniors', 'Adoption', 'Seattle, WA', 'Adoption fee waived',
    'Gus and Tilly, 11 and 12, love laps and sunshine. Must go together.');
}
