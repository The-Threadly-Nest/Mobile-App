// Explicit bootstrap only. Never run automatically on deploy or startup.
require('dotenv/config');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

async function main() {
  const email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD;
  const allowed = (process.env.PLATFORM_ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase());
  if (!email || !password || password.length < 12 || Buffer.byteLength(password) > 72) throw Error('Set SUPERADMIN_EMAIL and a new SUPERADMIN_PASSWORD of 12–72 bytes.');
  if (!allowed.includes(email)) throw Error('Add this exact email to PLATFORM_ADMIN_EMAILS first.');
  if (process.env.CONFIRM_ADMIN_BOOTSTRAP !== email) throw Error('Set CONFIRM_ADMIN_BOOTSTRAP to the exact administrator email.');
  const connectionString = process.env.IDENTITY_DATABASE_URL || process.env.DIRECT_URL;
  if (!connectionString) throw Error('A privileged IDENTITY_DATABASE_URL or DIRECT_URL is required.');
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`bootstrap:${email}`]);
    const existing = await client.query('SELECT id FROM users WHERE lower(email)=$1', [email]);
    if (existing.rowCount) throw Error('Account already exists. No password, verification or privileges changed. Review it explicitly instead.');
    const passwordHash = await bcrypt.hash(password, 12);
    const id = randomUUID();
    await client.query('INSERT INTO users (id,email,name,role,active,"passwordHash","emailVerifiedAt","createdAt","updatedAt") VALUES ($1,$2,$3,$4,true,$5,now(),now(),now())', [id, email, 'Owuja Superadmin', 'admin', passwordHash]);
    await client.query('INSERT INTO platform_admin_memberships ("userId",role) VALUES ($1,$2)', [id, 'superadmin']);
    await client.query('COMMIT');
    console.log('Platform administrator created. No fashion house or payment access was fabricated.');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { await client.end(); }
}
main().catch(() => { console.error('Admin bootstrap failed. Check configuration or existing account. No credentials are logged.'); process.exitCode = 1; });
