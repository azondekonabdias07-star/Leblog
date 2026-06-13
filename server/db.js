import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';

export function createDatabase(path = process.env.DATABASE_URL || 'connectlove.sqlite') {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      age INTEGER NOT NULL CHECK(age >= 18),
      gender TEXT NOT NULL,
      contact TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      location TEXT DEFAULT '',
      interests TEXT DEFAULT '[]',
      status TEXT DEFAULT 'offline',
      is_admin INTEGER DEFAULT 0,
      blocked INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS likes (
      liker_id INTEGER NOT NULL,
      liked_id INTEGER NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('like','pass')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (liker_id, liked_id)
    );
    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a INTEGER NOT NULL,
      user_b INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_a, user_b)
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 500,
      currency TEXT NOT NULL DEFAULT 'FCFA',
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      transaction_ref TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  seed(db);
  return db;
}

function seed(db) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count) return;
  const hash = bcrypt.hashSync('password123', 10);
  const users = [
    ['Admin ConnectLove', 30, 'Femme', 'admin@connectlove.app', hash, 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400', 'Administratrice bienveillante de la communauté.', 'Cotonou', ['sécurité','communauté'], 1],
    ['Amina K.', 25, 'Femme', 'amina@example.com', hash, 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=400', 'J’aime les couchers de soleil, la danse et les discussions profondes.', 'Porto-Novo', ['danse','voyage','musique'], 0],
    ['Serge M.', 29, 'Homme', 'serge@example.com', hash, 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400', 'Entrepreneur, fan de foot et de cuisine béninoise.', 'Cotonou', ['football','cuisine','startup'], 0],
    ['Nadia T.', 27, 'Femme', 'nadia@example.com', hash, 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400', 'Recherche une connexion authentique et joyeuse.', 'Parakou', ['lecture','cinéma','randonnée'], 0]
  ];
  const insert = db.prepare('INSERT INTO users (full_name, age, gender, contact, password_hash, photo_url, bio, location, interests, is_admin, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  users.forEach(u => insert.run(...u.slice(0, 8), JSON.stringify(u[8]), u[9], 'online'));
}

export function publicUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return { ...safe, interests: JSON.parse(user.interests || '[]'), hasActiveSubscription: Boolean(user.hasActiveSubscription) };
}

export function hasActiveSubscription(db, userId) {
  const row = db.prepare("SELECT 1 FROM subscriptions WHERE user_id = ? AND status = 'active' AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC LIMIT 1").get(userId);
  return Boolean(row);
}
