-- Minimal verification audit. No raw NIN/BVN, dates of birth, provider payloads,
-- identity images, or signed document URLs are persisted.
CREATE TABLE seller_kyc_sessions (
  reference text PRIMARY KEY,
  "houseId" text NOT NULL,
  "userId" text NOT NULL,
  "widgetId" text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('sandbox','live')),
  "identityHash" text NOT NULL,
  "consentVersion" text NOT NULL,
  state text NOT NULL DEFAULT 'started' CHECK (state IN ('started','review','verified','failed')),
  reason text,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seller_kyc_house_idx ON seller_kyc_sessions ("houseId",mode,"widgetId","createdAt" DESC);
CREATE TABLE seller_kyc_events (
  hash text PRIMARY KEY,
  reference text NOT NULL REFERENCES seller_kyc_sessions(reference),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE seller_kyc_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_kyc_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_kyc_sessions,seller_kyc_events FROM PUBLIC,owuja_runtime;
