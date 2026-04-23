const express = require('express');
const pool = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { createProductSchema, updateProductSchema, listQuerySchema } = require('../validators/product');

const router = express.Router();

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('utf8'), 10);
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const data = createProductSchema.parse(req.body);
    const [result] = await pool.execute(
      'INSERT INTO products (sku, name, price_cents, stock) VALUES (?, ?, ?, ?)',
      [data.sku, data.name, data.price_cents, data.stock]
    );
    const [rows] = await pool.execute(
      'SELECT id, sku, name, price_cents, stock, created_at FROM products WHERE id = ?',
      [result.insertId]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { search, cursor, limit } = listQuerySchema.parse(req.query);
    const params = [];
    let sql = 'SELECT id, sku, name, price_cents, stock, created_at FROM products WHERE 1=1';

    if (cursor) {
      sql += ' AND id > ?';
      params.push(decodeCursor(cursor));
    }

    if (search) {
      sql += ' AND (name LIKE ? OR sku LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    sql += ' ORDER BY id ASC LIMIT ?';
    params.push(limit + 1);

    const [rows] = await pool.execute(sql, params);
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? encodeCursor(items[items.length - 1].id) : null;

    res.json({ data: items, next_cursor: nextCursor });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const [rows] = await pool.execute(
      'SELECT id, sku, name, price_cents, stock, created_at FROM products WHERE id = ?',
      [id]
    );

    if (!rows.length) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const data = updateProductSchema.parse(req.body);
    if (!Object.keys(data).length) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    const [existing] = await pool.execute('SELECT id FROM products WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json({ error: 'Product not found' });

    const fields = Object.keys(data).map((k) => `${k} = ?`).join(', ');
    const values = [...Object.values(data), id];
    await pool.execute(`UPDATE products SET ${fields} WHERE id = ?`, values);

    const [rows] = await pool.execute(
      'SELECT id, sku, name, price_cents, stock, created_at FROM products WHERE id = ?',
      [id]
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
