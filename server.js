const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const port = Number(process.env.PORT) || 3000;
const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'store.sqlite'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    price REAL NOT NULL CHECK (price >= 0),
    image TEXT NOT NULL,
    badge TEXT,
    stock INTEGER NOT NULL DEFAULT 20 CHECK (stock >= 0)
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    customer_name TEXT NOT NULL,
    address TEXT NOT NULL,
    total REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
`);

class SQLiteSessionStore extends session.Store {
  constructor(database) {
    super();
    this.db = database;
    this.getStatement = database.prepare('SELECT sess, expires FROM sessions WHERE sid = ?');
    this.setStatement = database.prepare('INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires');
    this.touchStatement = database.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
    this.deleteStatement = database.prepare('DELETE FROM sessions WHERE sid = ?');
    this.pruneStatement = database.prepare('DELETE FROM sessions WHERE expires <= ?');
  }
  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row) return callback(null, null);
      if (row.expires <= Date.now()) { this.deleteStatement.run(sid); return callback(null, null); }
      callback(null, JSON.parse(row.sess));
    } catch (error) { callback(error); }
  }
  set(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 7 * 24 * 60 * 60 * 1000;
      this.setStatement.run(sid, JSON.stringify(sess), expires);
      this.pruneStatement.run(Date.now());
      callback(null);
    } catch (error) { callback(error); }
  }
  touch(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 7 * 24 * 60 * 60 * 1000;
      this.touchStatement.run(expires, sid);
      callback(null);
    } catch (error) { callback(error); }
  }
  destroy(sid, callback = () => {}) {
    try { this.deleteStatement.run(sid); callback(null); } catch (error) { callback(error); }
  }
}

const seed = db.prepare(`INSERT INTO products (name, category, description, price, image, badge, stock)
  SELECT @name, @category, @description, @price, @image, @badge, @stock
  WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = @name)`);
const products = [
  ['Everyday Tote', 'Accessories', 'A roomy, beautifully simple carryall made for market mornings, city walks, and everything in between.', 48, 'photo-1590874103328-eac38a683ce7', 'BESTSELLER', 18],
  ['Ceramic Pour-over Set', 'Home', 'Slow down your morning ritual with a handmade stoneware dripper and matching cup.', 64, 'photo-1495474472287-4d71bcdd2085', 'HANDMADE', 12],
  ['Soft Knit Throw', 'Home', 'An easy layer for cool evenings. Woven from a soft, breathable cotton blend.', 92, 'photo-1600210492486-724fe5c67fb0', 'NEW', 10],
  ['Field Notes Journal', 'Stationery', 'A hard-wearing linen cover, smooth recycled pages, and plenty of space for big ideas.', 28, 'photo-1531346878377-a5be20888e57', null, 30],
  ['Sunday Candle', 'Home', 'A gentle blend of cedar, fig, and amber, poured by hand in a reusable glass vessel.', 36, 'photo-1603006905003-be475563bc59', 'LOW STOCK', 8],
  ['Everyday Bottle', 'Accessories', 'Keep your water close with a durable double-wall bottle that keeps drinks cold all day.', 32, 'photo-1602143407151-7111542de6e8', null, 25],
  ['Studio Crossbody', 'Accessories', 'A compact, hands-free bag with thoughtful pockets and an adjustable recycled strap.', 76, 'photo-1548036328-c9fa89d128fa', 'POPULAR', 14],
  ['Linen Table Set', 'Home', 'Soft washed linen napkins, ready for weekday dinners and long weekend lunches alike.', 54, 'photo-1603199506016-b9a594b593c0', null, 16]
].map(([name, category, description, price, photo, badge, stock]) => ({
  name, category, description, price, badge, stock,
  image: `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=900&q=85`
}));
function transaction(action) {
  return (...args) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action(...args);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
}
transaction(() => products.forEach(product => seed.run(product)))();

app.use(express.json({ limit: '20kb' }));
app.use(session({
  store: new SQLiteSessionStore(db),
  secret: process.env.SESSION_SECRET || 'replace-this-session-secret-before-deploying',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

const userView = user => user ? { id: user.id, name: user.name, email: user.email } : null;
function requireUser(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}
function validText(value, min, max) {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

app.get('/api/products', (req, res) => {
  const { category, q, sort } = req.query;
  let sql = 'SELECT * FROM products WHERE stock >= 0';
  const params = [];
  if (category && category !== 'All') { sql += ' AND category = ?'; params.push(String(category)); }
  if (q) { sql += ' AND (name LIKE ? OR description LIKE ?)'; params.push(`%${String(q).slice(0, 80)}%`, `%${String(q).slice(0, 80)}%`); }
  sql += sort === 'price-low' ? ' ORDER BY price ASC' : sort === 'price-high' ? ' ORDER BY price DESC' : ' ORDER BY id ASC';
  res.json(db.prepare(sql).all(...params));
});
app.get('/api/products/:id', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json(product);
});
app.get('/api/me', (req, res) => {
  const user = req.session.userId ? db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.session.userId) : null;
  if (req.session.userId && !user) req.session.userId = null;
  res.json({ user: userView(user) });
});
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!validText(name, 2, 80) || !validText(email, 5, 160) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 8 || password.length > 100) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and a password with at least 8 characters.' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name.trim(), email.trim().toLowerCase(), hash);
    req.session.userId = Number(result.lastInsertRowid);
    res.status(201).json({ user: { id: Number(result.lastInsertRowid), name: name.trim(), email: email.trim().toLowerCase() } });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'An account with that email already exists.' });
    res.status(500).json({ error: 'Could not create your account.' });
  }
});
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!validText(email, 5, 160) || typeof password !== 'string') return res.status(400).json({ error: 'Enter your email and password.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'That email and password do not match.' });
  req.session.userId = user.id;
  res.json({ user: userView(user) });
});
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.post('/api/orders', requireUser, (req, res) => {
  const { items, customerName, address } = req.body || {};
  if (!Array.isArray(items) || items.length < 1 || items.length > 30 || !validText(customerName, 2, 100) || !validText(address, 8, 300)) {
    return res.status(400).json({ error: 'Add items and enter a name and delivery address.' });
  }
  const quantities = new Map();
  for (const item of items) {
    if (!Number.isInteger(item.productId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) return res.status(400).json({ error: 'One or more cart quantities are invalid.' });
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
  }
  try {
    const createOrder = transaction(() => {
      const productsInOrder = [...quantities].map(([id, quantity]) => {
        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
        if (!product || product.stock < quantity) throw new Error(`Sorry, ${product?.name || 'a product'} is out of stock.`);
        return { ...product, quantity };
      });
      const total = productsInOrder.reduce((sum, product) => sum + product.price * product.quantity, 0);
      const order = db.prepare('INSERT INTO orders (user_id, customer_name, address, total) VALUES (?, ?, ?, ?)')
        .run(req.session.userId, customerName.trim(), address.trim(), total);
      const addItem = db.prepare('INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price) VALUES (?, ?, ?, ?, ?)');
      const reduceStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
      for (const product of productsInOrder) {
        addItem.run(order.lastInsertRowid, product.id, product.name, product.quantity, product.price);
        reduceStock.run(product.quantity, product.id);
      }
      return { id: Number(order.lastInsertRowid), total, items: productsInOrder.map(({ id, name, quantity, price }) => ({ productId: id, name, quantity, price })) };
    });
    res.status(201).json({ order: createOrder() });
  } catch (error) {
    if (error.message.startsWith('Sorry,')) return res.status(409).json({ error: error.message });
    res.status(500).json({ error: 'Your order could not be placed. Please try again.' });
  }
});
app.get('/api/orders', requireUser, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(req.session.userId);
  const itemQuery = db.prepare('SELECT product_name AS name, quantity, unit_price AS price FROM order_items WHERE order_id = ?');
  res.json(orders.map(order => ({ ...order, items: itemQuery.all(order.id) })));
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(port, () => console.log(`Store running at http://localhost:${port}`));
