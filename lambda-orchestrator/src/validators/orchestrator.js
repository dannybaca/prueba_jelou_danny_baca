const { z } = require('zod');

const createAndConfirmSchema = z.object({
  customer_id: z.number().int().positive(),
  items: z.array(
    z.object({
      product_id: z.number().int().positive(),
      qty: z.number().int().positive(),
    })
  ).min(1, 'Order must have at least one item'),
  idempotency_key: z.string().min(1),
  correlation_id: z.string().optional(),
});

module.exports = { createAndConfirmSchema };
