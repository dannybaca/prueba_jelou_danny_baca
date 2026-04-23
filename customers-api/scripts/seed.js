require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'b2b_user',
    password: process.env.DB_PASSWORD || 'b2b_password',
    database: process.env.DB_NAME || 'b2b_orders',
    multipleStatements: true,
  });

  const sql = fs.readFileSync(path.join(__dirname, '../../db/seed.sql'), 'utf8');
  await conn.query(sql);
  console.log('Seed complete');
  await conn.end();
}

main().catch((err) => { console.error(err); process.exit(1); });
