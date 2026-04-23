const express = require('express');
const { createAndConfirmSchema } = require('./validators/orchestrator');
const { getCustomer } = require('./services/customersService');
const { createOrder, confirmOrder } = require('./services/ordersService');

const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'lambda-orchestrator' }));

app.post('/orchestrator/create-and-confirm-order', async (req, res) => {
  let parsed;
  try {
    parsed = createAndConfirmSchema.parse(req.body);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
      });
    }
    return res.status(400).json({ success: false, error: 'Invalid request body' });
  }

  const { customer_id, items, idempotency_key, correlation_id } = parsed;
  const correlationId = correlation_id || `corr-${Date.now()}`;

  try {
    // Step 1: Validate customer via Customers API internal endpoint
    const customer = await getCustomer(customer_id);
    if (!customer) {
      return res.status(404).json({
        success: false,
        correlationId,
        error: `Customer ${customer_id} not found`,
      });
    }

    // Step 2: Create order
    let order;
    try {
      order = await createOrder(customer_id, items);
    } catch (err) {
      return res.status(err.status || 502).json({
        success: false,
        correlationId,
        error: err.message,
        details: err.data,
      });
    }

    // Step 3: Confirm order (idempotent)
    let confirmedOrder;
    try {
      confirmedOrder = await confirmOrder(order.id, idempotency_key);
    } catch (err) {
      return res.status(err.status || 502).json({
        success: false,
        correlationId,
        error: err.message,
        details: err.data,
      });
    }

    // Step 4: Return consolidated response
    res.status(200).json({
      success: true,
      correlationId,
      data: {
        customer,
        order: {
          id: confirmedOrder.id,
          status: confirmedOrder.status,
          total_cents: confirmedOrder.total_cents,
          items: confirmedOrder.items,
        },
      },
    });
  } catch (err) {
    console.error('Orchestrator error:', err);
    res.status(502).json({
      success: false,
      correlationId,
      error: err.message || 'Upstream service error',
    });
  }
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

module.exports = app;
