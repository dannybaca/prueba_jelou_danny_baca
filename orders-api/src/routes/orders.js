const express = require('express');
const pool = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { createOrderSchema, listQuerySchema } = require('../validators/order');
const { getCustomer } = require('../services/customersService');

const router = express.Router();

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('utf8'), 10);
}

async function fetchOrderById(conn, orderId) {
  const [orders] = await conn.execute(
    'SELECT id, customer_id, status, total_cents, created_at, confirmed_at FROM orders WHERE id = ?',
    [orderId]
  );
  if (!orders.length) return null;

  const [items] = await conn.execute(
    `SELECT oi.id, oi.product_id, p.sku, p.name, oi.qty, oi.unit_price_cents, oi.subtotal_cents
     FROM order_items oi JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`,
    [orderId]
  );

  return { ...orders[0], items };
}

router.post('/', requireAuth, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { customer_id, items } = createOrderSchema.parse(req.body);

    const customer = await getCustomer(customer_id);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    await conn.beginTransaction();

    const productIds = items.map((i) => i.product_id);
    const placeholders = productIds.map(() => '?').join(',');
    const [products] = await conn.execute(
      `SELECT id, price_cents, stock FROM products WHERE id IN (${placeholders}) FOR UPDATE`,
      productIds
    );

    const productMap = {};
    for (const p of products) productMap[p.id] = p;

    for (const item of items) {
      const product = productMap[item.product_id];
      if (!product) {
        await conn.rollback();
        return res.status(422).json({ error: `Product ${item.product_id} not found` });
      }
      if (product.stock < item.qty) {
        await conn.rollback();
        return res.status(422).json({
          error: `Insufficient stock for product ${item.product_id}. Available: ${product.stock}, requested: ${item.qty}`,
        });
      }
    }

    const total_cents = items.reduce((sum, item) => {
      return sum + productMap[item.product_id].price_cents * item.qty;
    }, 0);

    const [orderResult] = await conn.execute(
      'INSERT INTO orders (customer_id, status, total_cents) VALUES (?, ?, ?)',
      [customer_id, 'CREATED', total_cents]
    );
    const orderId = orderResult.insertId;

    for (const item of items) {
      const product = productMap[item.product_id];
      const subtotal = product.price_cents * item.qty;
      await conn.execute(
        'INSERT INTO order_items (order_id, product_id, qty, unit_price_cents, subtotal_cents) VALUES (?, ?, ?, ?, ?)',
        [orderId, item.product_id, item.qty, product.price_cents, subtotal]
      );
      await conn.execute(
        'UPDATE products SET stock = stock - ? WHERE id = ?',
        [item.qty, item.product_id]
      );
    }

    await conn.commit();

    const order = await fetchOrderById(pool, orderId);
    res.status(201).json(order);
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { status, from, to, cursor, limit } = listQuerySchema.parse(req.query);
    const params = [];
    let sql = 'SELECT id, customer_id, status, total_cents, created_at, confirmed_at FROM orders WHERE 1=1';

    if (cursor) {
      sql += ' AND id > ?';
      params.push(decodeCursor(cursor));
    }
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (from) {
      sql += ' AND created_at >= ?';
      params.push(new Date(from));
    }
    if (to) {
      sql += ' AND created_at <= ?';
      params.push(new Date(to));
    }

    sql += ' ORDER BY id ASC LIMIT ?';
    params.push(limit + 1);

    const [rows] = await pool.execute(sql, params);
    const hasMore = rows.length > limit;
    const orders = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? encodeCursor(orders[orders.length - 1].id) : null;

    res.json({ data: orders, next_cursor: nextCursor });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const order = await fetchOrderById(pool, id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json(order);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm', requireAuth, async (req, res, next) => {
  const idempotencyKey = req.headers['x-idempotency-key'];
  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Missing X-Idempotency-Key header' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.execute(
      'SELECT status, response_body FROM idempotency_keys WHERE `key` = ? AND expires_at > NOW() FOR UPDATE',
      [idempotencyKey]
    );

    if (existing.length) {
      await conn.commit();
      if (existing[0].status === 'PROCESSING') {
        return res.status(409).json({ error: 'Request is being processed' });
      }
      return res.status(200).json(existing[0].response_body);
    }

    const orderId = parseInt(req.params.id, 10);
    if (!orderId) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid id' });
    }

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await conn.execute(
      'INSERT INTO idempotency_keys (`key`, target_type, target_id, status, expires_at) VALUES (?, ?, ?, ?, ?)',
      [idempotencyKey, 'order_confirm', orderId, 'PROCESSING', expiresAt]
    );

    const [orders] = await conn.execute(
      'SELECT id, status FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );

    if (!orders.length) {
      await conn.execute("UPDATE idempotency_keys SET status = 'FAILED' WHERE `key` = ?", [idempotencyKey]);
      await conn.commit();
      return res.status(404).json({ error: 'Order not found' });
    }

    if (orders[0].status === 'CONFIRMED') {
      const order = await fetchOrderById(conn, orderId);
      await conn.execute(
        "UPDATE idempotency_keys SET status = 'COMPLETED', response_body = ? WHERE `key` = ?",
        [JSON.stringify(order), idempotencyKey]
      );
      await conn.commit();
      return res.status(200).json(order);
    }

    if (orders[0].status !== 'CREATED') {
      await conn.execute("UPDATE idempotency_keys SET status = 'FAILED' WHERE `key` = ?", [idempotencyKey]);
      await conn.commit();
      return res.status(422).json({ error: `Cannot confirm order with status ${orders[0].status}` });
    }

    await conn.execute(
      "UPDATE orders SET status = 'CONFIRMED', confirmed_at = NOW() WHERE id = ?",
      [orderId]
    );

    const order = await fetchOrderById(conn, orderId);
    await conn.execute(
      "UPDATE idempotency_keys SET status = 'COMPLETED', response_body = ? WHERE `key` = ?",
      [JSON.stringify(order), idempotencyKey]
    );

    await conn.commit();
    res.status(200).json(order);
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const orderId = parseInt(req.params.id, 10);
    if (!orderId) return res.status(400).json({ error: 'Invalid id' });

    await conn.beginTransaction();

    const [orders] = await conn.execute(
      'SELECT id, status, confirmed_at FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );

    if (!orders.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orders[0];

    if (order.status === 'CANCELED') {
      await conn.rollback();
      return res.status(422).json({ error: 'Order is already canceled' });
    }

    if (order.status === 'CONFIRMED') {
      const confirmedAt = new Date(order.confirmed_at);
      const minutesSinceConfirm = (Date.now() - confirmedAt.getTime()) / 60000;
      if (minutesSinceConfirm > 10) {
        await conn.rollback();
        return res.status(422).json({ error: 'Cannot cancel confirmed order after 10 minutes' });
      }
    }

    const [items] = await conn.execute(
      'SELECT product_id, qty FROM order_items WHERE order_id = ?',
      [orderId]
    );

    for (const item of items) {
      await conn.execute(
        'UPDATE products SET stock = stock + ? WHERE id = ?',
        [item.qty, item.product_id]
      );
    }

    await conn.execute("UPDATE orders SET status = 'CANCELED' WHERE id = ?", [orderId]);

    await conn.commit();

    const updatedOrder = await fetchOrderById(pool, orderId);
    res.status(200).json(updatedOrder);
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

module.exports = router;
