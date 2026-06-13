import test from 'node:test';
import assert from 'node:assert/strict';
import { app, db } from '../server/index.js';

async function post(path, body, token) {
  return fetch(`http://127.0.0.1:${globalThis.port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
}

test('subscription simulation activates paid access', async t => {
  const server = app.listen(0); globalThis.port = server.address().port; t.after(() => server.close());
  const login = await post('/api/auth/login', { contact: 'amina@example.com', password: 'password123' });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  let me = await (await fetch(`http://127.0.0.1:${globalThis.port}/api/me`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert.equal(me.hasActiveSubscription, false);
  const payment = await post('/api/payments/simulate', { provider: 'MTN' }, token);
  assert.equal(payment.status, 201);
  me = await (await fetch(`http://127.0.0.1:${globalThis.port}/api/me`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert.equal(me.hasActiveSubscription, true);
  assert.equal(db.prepare('SELECT amount FROM subscriptions WHERE user_id=?').get(me.id).amount, 500);
});
