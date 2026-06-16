const express = require('express');
const mysql = require('mysql2/promise');
const app = express();
app.use(express.json());

const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306'),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'testdb',
};


// ── Auto-create database + tables on startup ──
async function initSchema() {
  const NO_DB = { host: DB_CONFIG.host, port: DB_CONFIG.port, user: DB_CONFIG.user, password: DB_CONFIG.password };
  const db = await mysql.createConnection(NO_DB);
  try {
    await db.execute(`CREATE DATABASE IF NOT EXISTS \`${DB_CONFIG.database}\``);
    await db.execute(`USE \`${DB_CONFIG.database}\``);
    await db.execute(`CREATE TABLE IF NOT EXISTS users (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
)`);
  } finally { await db.end(); }
}
initSchema().catch(err => console.error('Schema init error:', err.message));

app.post('/api/users', async (req, res) => {
  const body = req.body;
  const db = await mysql.createConnection(DB_CONFIG);
  try {
  await db.execute(`INSERT INTO users (name, email) VALUES ('John', 'john@x.com')`);
  res.status(201).json({"created":true});
  return;
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    await db.end();
  }
});

app.listen(8000, () => console.log('FlowBack API running on port 8000'));
