const express = require('express');
const pool = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { createCustomerSchema, updateCustomerSchema, listQuerySchema } = require('../validators/customer');

const router = express.Router();

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('utf8'), 10);
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const data = createCustomerSchema.parse(req.body);
    const [result] = await pool.execute(
      'INSERT INTO customers (name, email, phone) VALUES (?, ?, ?)',
      [data.name, data.email, data.phone || null]
    );
    const [rows] = await pool.execute(
      'SELECT id, name, email, phone, created_at FROM customers WHERE id = ?',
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
    let sql = 'SELECT id, name, email, phone, created_at FROM customers WHERE deleted_at IS NULL';

    if (cursor) {
      sql += ' AND id > ?';
      params.push(decodeCursor(cursor));
    }

    if (search) {
      sql += ' AND (name LIKE ? OR email LIKE ?)';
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
      'SELECT id, name, email, phone, created_at FROM customers WHERE id = ? AND deleted_at IS NULL',
      [id]
    );

    if (!rows.length) return res.status(404).json({ error: 'Customer not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const data = updateCustomerSchema.parse(req.body);
    if (!Object.keys(data).length) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    const [existing] = await pool.execute(
      'SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (!existing.length) return res.status(404).json({ error: 'Customer not found' });

    const fields = Object.keys(data).map((k) => `${k} = ?`).join(', ');
    const values = [...Object.values(data), id];
    await pool.execute(`UPDATE customers SET ${fields} WHERE id = ?`, values);

    const [rows] = await pool.execute(
      'SELECT id, name, email, phone, created_at FROM customers WHERE id = ?',
      [id]
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const [existing] = await pool.execute(
      'SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (!existing.length) return res.status(404).json({ error: 'Customer not found' });

    await pool.execute('UPDATE customers SET deleted_at = NOW() WHERE id = ?', [id]);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
