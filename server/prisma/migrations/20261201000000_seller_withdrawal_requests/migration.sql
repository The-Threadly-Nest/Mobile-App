CREATE TABLE seller_withdrawal_requests (
  "orderId" text PRIMARY KEY REFERENCES orders(id),
  "houseId" text NOT NULL REFERENCES fashion_houses(id),
  "requestedBy" text NOT NULL REFERENCES users(id),
  mode text NOT NULL CHECK (mode IN ('sandbox','live')),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE seller_withdrawal_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_withdrawal_requests FROM PUBLIC,owuja_runtime;
