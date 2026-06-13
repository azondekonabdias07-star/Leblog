import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { nanoid } from 'nanoid';
import { createDatabase, publicUser, hasActiveSubscription } from './db.js';

export const app = express();
export const db = createDatabase(process.env.NODE_ENV === 'test' ? ':memory:' : undefined);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

const sign = user => jwt.sign({ id: user.id, isAdmin: Boolean(user.is_admin) }, JWT_SECRET, { expiresIn: '7d' });
function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Authentification requise' });
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { return res.status(401).json({ error: 'Session invalide' }); }
}
function admin(req, res, next) { if (!req.user?.isAdmin) return res.status(403).json({ error: 'Admin requis' }); next(); }
function userById(id) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (user) user.hasActiveSubscription = hasActiveSubscription(db, id);
  return user;
}
function requireChatAccess(req, res, next) {
  if (!hasActiveSubscription(db, req.user.id)) return res.status(402).json({ error: 'Abonnement actif requis pour discuter (500 FCFA/mois)' });
  next();
}

app.post('/api/auth/register', (req, res) => {
  const { fullName, age, gender, contact, password } = req.body;
  if (!fullName || !age || !gender || !contact || !password) return res.status(400).json({ error: 'Champs requis manquants' });
  if (Number(age) < 18) return res.status(400).json({ error: 'ConnectLove est réservé aux adultes de 18 ans et plus' });
  const hash = bcrypt.hashSync(password, 10);
  try {
    const info = db.prepare('INSERT INTO users (full_name, age, gender, contact, password_hash, status) VALUES (?, ?, ?, ?, ?, ?)').run(fullName, age, gender, contact, hash, 'online');
    const user = userById(info.lastInsertRowid);
    res.status(201).json({ token: sign(user), user: publicUser(user) });
  } catch { res.status(409).json({ error: 'Email ou téléphone déjà utilisé' }); }
});

app.post('/api/auth/login', (req, res) => {
  const { contact, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE contact = ? AND blocked = 0').get(contact);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Identifiants invalides' });
  db.prepare("UPDATE users SET status = 'online' WHERE id = ?").run(user.id);
  const fresh = userById(user.id);
  res.json({ token: sign(fresh), user: publicUser(fresh) });
});
app.post('/api/auth/logout', auth, (req, res) => { db.prepare("UPDATE users SET status = 'offline' WHERE id = ?").run(req.user.id); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json(publicUser(userById(req.user.id))));
app.put('/api/me/profile', auth, (req, res) => {
  const { photoUrl = '', bio = '', location = '', interests = [] } = req.body;
  db.prepare('UPDATE users SET photo_url=?, bio=?, location=?, interests=? WHERE id=?').run(photoUrl, bio.slice(0, 280), location, JSON.stringify(interests), req.user.id);
  res.json(publicUser(userById(req.user.id)));
});

app.get('/api/profiles', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM users WHERE id != ? AND blocked = 0 AND id NOT IN (SELECT liked_id FROM likes WHERE liker_id = ?) ORDER BY created_at DESC LIMIT 30').all(req.user.id, req.user.id);
  res.json(rows.map(u => publicUser({ ...u, hasActiveSubscription: hasActiveSubscription(db, u.id) })));
});
app.post('/api/swipe', auth, (req, res) => {
  const { profileId, decision } = req.body;
  if (!['like', 'pass'].includes(decision)) return res.status(400).json({ error: 'Décision invalide' });
  db.prepare('INSERT OR REPLACE INTO likes (liker_id, liked_id, decision) VALUES (?, ?, ?)').run(req.user.id, profileId, decision);
  let match = null;
  if (decision === 'like') {
    const reciprocal = db.prepare("SELECT 1 FROM likes WHERE liker_id = ? AND liked_id = ? AND decision = 'like'").get(profileId, req.user.id);
    if (reciprocal && hasActiveSubscription(db, req.user.id) && hasActiveSubscription(db, profileId)) {
      const a = Math.min(req.user.id, profileId), b = Math.max(req.user.id, profileId);
      db.prepare('INSERT OR IGNORE INTO matches (user_a, user_b) VALUES (?, ?)').run(a, b);
      match = db.prepare('SELECT * FROM matches WHERE user_a=? AND user_b=?').get(a, b);
    }
  }
  res.json({ matched: Boolean(match), match });
});
app.get('/api/matches', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM matches WHERE user_a = ? OR user_b = ? ORDER BY created_at DESC').all(req.user.id, req.user.id);
  res.json(rows.map(m => ({ ...m, partner: publicUser(userById(m.user_a === req.user.id ? m.user_b : m.user_a)) })));
});
app.get('/api/messages/:matchId', auth, requireChatAccess, (req, res) => {
  const match = db.prepare('SELECT * FROM matches WHERE id=? AND (user_a=? OR user_b=?)').get(req.params.matchId, req.user.id, req.user.id);
  if (!match) return res.status(404).json({ error: 'Match introuvable' });
  const partnerId = match.user_a === req.user.id ? match.user_b : match.user_a;
  if (!hasActiveSubscription(db, partnerId)) return res.status(402).json({ error: 'Les deux membres doivent avoir un abonnement actif' });
  res.json(db.prepare('SELECT * FROM messages WHERE match_id=? ORDER BY created_at ASC').all(req.params.matchId));
});
app.post('/api/messages/:matchId', auth, requireChatAccess, (req, res) => {
  const { body } = req.body;
  if (!body || body.length > 1000) return res.status(400).json({ error: 'Message invalide' });
  const match = db.prepare('SELECT * FROM matches WHERE id=? AND (user_a=? OR user_b=?)').get(req.params.matchId, req.user.id, req.user.id);
  if (!match) return res.status(404).json({ error: 'Match introuvable' });
  const partnerId = match.user_a === req.user.id ? match.user_b : match.user_a;
  if (!hasActiveSubscription(db, partnerId)) return res.status(402).json({ error: 'Les deux membres doivent avoir un abonnement actif' });
  const info = db.prepare('INSERT INTO messages (match_id, sender_id, body) VALUES (?, ?, ?)').run(req.params.matchId, req.user.id, body.trim());
  res.status(201).json(db.prepare('SELECT * FROM messages WHERE id=?').get(info.lastInsertRowid));
});
app.post('/api/payments/simulate', auth, (req, res) => {
  const provider = req.body.provider || 'MTN';
  if (!['Moov', 'MTN', 'Celtiis'].includes(provider)) return res.status(400).json({ error: 'Opérateur non supporté' });
  const start = new Date(); const expires = new Date(start); expires.setMonth(expires.getMonth() + 1);
  const ref = `${provider}-${nanoid(10)}`;
  db.prepare('INSERT INTO subscriptions (user_id, provider, status, started_at, expires_at, transaction_ref) VALUES (?, ?, ?, ?, ?, ?)').run(req.user.id, provider, 'active', start.toISOString(), expires.toISOString(), ref);
  res.status(201).json({ provider, amount: 500, currency: 'FCFA', transactionRef: ref, expiresAt: expires.toISOString() });
});
app.get('/api/admin/stats', auth, admin, (req, res) => res.json({
  users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
  activeSubscriptions: db.prepare("SELECT COUNT(*) c FROM subscriptions WHERE status='active' AND datetime(expires_at)>datetime('now')").get().c,
  revenueFcfa: db.prepare("SELECT COALESCE(SUM(amount),0) c FROM subscriptions WHERE status='active'").get().c,
  matches: db.prepare('SELECT COUNT(*) c FROM matches').get().c
}));
app.get('/api/admin/users', auth, admin, (req, res) => res.json(db.prepare('SELECT id, full_name, contact, age, gender, blocked, created_at FROM users ORDER BY created_at DESC').all()));
app.post('/api/admin/users/:id/block', auth, admin, (req, res) => { db.prepare('UPDATE users SET blocked = 1 WHERE id=?').run(req.params.id); res.json({ ok: true }); });

if (process.env.NODE_ENV !== 'test') {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`ConnectLove API prête sur http://localhost:${port}`));
}
