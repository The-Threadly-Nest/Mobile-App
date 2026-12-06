CREATE TABLE order_discounts (
  "orderId" text PRIMARY KEY REFERENCES orders(id),
  "originalPrice" integer NOT NULL CHECK ("originalPrice" > 0),
  amount integer NOT NULL CHECK (amount > 0 AND amount < "originalPrice"),
  reason text NOT NULL,
  "appliedBy" text NOT NULL REFERENCES users(id),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE order_discounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON order_discounts FROM PUBLIC, owuja_runtime;
