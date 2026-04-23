const fetch = require('node-fetch');

async function getCustomer(customerId) {
  const url = `${process.env.CUSTOMERS_API_URL}/internal/customers/${customerId}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.SERVICE_TOKEN}` },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text();
    throw Object.assign(new Error(`Customers API error: ${body}`), { status: 502 });
  }

  return res.json();
}

module.exports = { getCustomer };
