USE b2b_orders;

INSERT INTO customers (name, email, phone) VALUES
  ('Acme Corp', 'acme@example.com', '+1-555-0100'),
  ('Globex Inc', 'globex@example.com', '+1-555-0200'),
  ('Initech LLC', 'initech@example.com', '+1-555-0300');

INSERT INTO products (sku, name, price_cents, stock) VALUES
  ('PROD-001', 'Widget Pro', 2999, 100),
  ('PROD-002', 'Gadget Plus', 4999, 50),
  ('PROD-003', 'Doohickey Max', 1499, 200),
  ('PROD-004', 'Thingamajig Elite', 9999, 25),
  ('PROD-005', 'Whatchamacallit Basic', 799, 500);

INSERT INTO orders (customer_id, status, total_cents, confirmed_at) VALUES
  (1, 'CONFIRMED', 8997, NOW() - INTERVAL 1 HOUR),
  (2, 'CREATED', 4999, NULL);

INSERT INTO order_items (order_id, product_id, qty, unit_price_cents, subtotal_cents) VALUES
  (1, 1, 3, 2999, 8997),
  (2, 2, 1, 4999, 4999);
