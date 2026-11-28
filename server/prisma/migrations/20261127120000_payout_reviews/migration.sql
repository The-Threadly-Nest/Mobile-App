-- Internal approvals only. No bank transfer is authorized by these records.
CREATE TABLE payout_reviews (
  "orderId" text PRIMARY KEY,
  fingerprint text NOT NULL,
  snapshot jsonb NOT NULL,
  state text NOT NULL CHECK (state IN ('awaiting_code','approved_held')),
  "approvedBy" text,
  "approvedAt" timestamptz,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payout_challenges (
  id text PRIMARY KEY,
  "orderId" text NOT NULL REFERENCES payout_reviews("orderId"),
  "adminId" text NOT NULL,
  "sessionHash" text NOT NULL,
  fingerprint text NOT NULL,
  "codeHash" text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  "expiresAt" timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('sending','sent','failed','used','revoked')),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payout_challenge_order ON payout_challenges ("orderId", "createdAt" DESC);
CREATE TABLE payout_audit (
  id text PRIMARY KEY,
  "orderId" text NOT NULL,
  "adminId" text NOT NULL,
  event text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payout_audit_created ON payout_audit ("createdAt" DESC);
ALTER TABLE payout_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON payout_reviews,payout_challenges,payout_audit FROM PUBLIC,owuja_runtime;
-- Audit records survive deletion of orders/accounts and cannot be edited.
CREATE FUNCTION prevent_payout_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Payout audit records are append-only'; END $$;
CREATE TRIGGER payout_audit_immutable BEFORE UPDATE OR DELETE ON payout_audit
FOR EACH ROW EXECUTE FUNCTION prevent_payout_audit_mutation();
