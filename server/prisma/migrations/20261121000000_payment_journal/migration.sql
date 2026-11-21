-- Internal financial records: no direct runtime/client access. Deliberately
-- retain audit records when an account/order is deleted; no cascading deletes.
CREATE TABLE payment_attempts (
  id TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('deposit', 'balance', 'full')),
  fingerprint TEXT NOT NULL,
  amount NUMERIC(17,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('NGN', 'USD')),
  "providerKey" TEXT NOT NULL UNIQUE,
  "requestBody" JSONB NOT NULL,
  state TEXT NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','submitting','open','collected','review')),
  "checkoutId" TEXT UNIQUE,
  "checkoutUrl" TEXT,
  "paymentId" TEXT UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("orderId", phase)
);
CREATE TABLE payment_request_keys (
  "customerId" TEXT NOT NULL,
  key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  "attemptId" TEXT NOT NULL REFERENCES payment_attempts(id),
  PRIMARY KEY ("customerId", key)
);
CREATE TABLE payment_webhook_events (
  id TEXT PRIMARY KEY,
  "payloadHash" TEXT NOT NULL,
  type TEXT NOT NULL,
  "attemptId" TEXT REFERENCES payment_attempts(id),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_request_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON payment_attempts, payment_request_keys, payment_webhook_events FROM PUBLIC, owuja_runtime;
