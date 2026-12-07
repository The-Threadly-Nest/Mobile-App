-- Sandbox recipient onboarding. These records never authorize money movement.
CREATE TABLE seller_payout_accounts (
  "houseId" text NOT NULL,
  mode text NOT NULL CHECK (mode='sandbox'),
  "platformId" text NOT NULL,
  "accountId" text,
  "destinationRecordId" text,
  "entityType" text NOT NULL CHECK ("entityType" IN ('individual','company')),
  "operationId" text NOT NULL UNIQUE,
  "consentedBy" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("houseId",mode,"platformId"),
  UNIQUE (mode,"platformId","accountId")
);
CREATE TABLE seller_payout_destinations (
  id text PRIMARY KEY,
  "houseId" text NOT NULL,
  mode text NOT NULL CHECK (mode='sandbox'),
  "platformId" text NOT NULL,
  "accountId" text NOT NULL,
  fingerprint text NOT NULL,
  "bankCode" text NOT NULL,
  "accountNumber" text NOT NULL,
  "destinationId" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("houseId",mode,"platformId",fingerprint)
);
ALTER TABLE seller_payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_payout_accounts,seller_payout_destinations FROM PUBLIC,owuja_runtime;
