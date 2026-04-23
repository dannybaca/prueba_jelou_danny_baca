const fetch = require('node-fetch');

const ORDERS_API_URL = () => process.env.ORDERS_API_URL;

let cachedToken = null;
let tokenExpiresAt = 0;

async function getOrdersToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60000) {
    return cachedToken;
  }

  if (process.env.ORDERS_SERVICE_JWT) {
    return process.env.ORDERS_SERVICE_JWT;
  }

  const res = await fetch(`${ORDERS_API_URL()}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.ORDERS_ADMIN_SECRET }),
  });

  if (!res.ok) throw new Error('Failed to obtain orders-api token');
  const data = await res.json();
  cachedToken = data.token;
  tokenExpiresAt = Date.now() + data.expires_in * 1000;
  return cachedToken;
}

async function createOrder(customerId, items) {
  const token = await getOrdersToken();
  const res = await fetch(`${ORDERS_API_URL()}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ customer_id: customerId, items }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw Object.assign(new Error(data.error || 'Failed to create order'), { status: res.status, data });
  }
  return data;
}

async function confirmOrder(orderId, idempotencyKey) {
  const token = await getOrdersToken();
  const res = await fetch(`${ORDERS_API_URL()}/orders/${orderId}/confirm`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Idempotency-Key': idempotencyKey,
    },
  });

  const data = await res.json();
  if (!res.ok) {
    throw Object.assign(new Error(data.error || 'Failed to confirm order'), { status: res.status, data });
  }
  return data;
}

module.exports = { createOrder, confirmOrder };
