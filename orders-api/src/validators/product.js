const { z } = require('zod');

const createProductSchema = z.object({
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(255),
  price_cents: z.number().int().positive(),
  stock: z.number().int().min(0).default(0),
});

const updateProductSchema = z.object({
  price_cents: z.number().int().positive().optional(),
  stock: z.number().int().min(0).optional(),
});

const listQuerySchema = z.object({
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = { createProductSchema, updateProductSchema, listQuerySchema };
