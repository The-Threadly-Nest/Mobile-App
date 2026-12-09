-- Explicitly requested cleanup: only the former provider's sandbox KYC audit.
-- Keep historical migrations immutable and retain any live KYC records.
DELETE FROM seller_kyc_events WHERE reference IN (SELECT reference FROM seller_kyc_sessions WHERE mode='sandbox');
DELETE FROM seller_kyc_sessions WHERE mode='sandbox';

CREATE TABLE seller_prembly_sessions (
 reference text PRIMARY KEY,
 "houseId" text NOT NULL,
 "userId" text NOT NULL,
 "widgetId" text NOT NULL,
 "organisationId" text NOT NULL,
 mode text NOT NULL CHECK (mode IN ('sandbox','live')),
 "consentVersion" text NOT NULL,
 "providerSessionId" text UNIQUE,
 "lastCheckedAt" timestamptz,
 state text NOT NULL DEFAULT 'started' CHECK (state IN ('started','review','verified','failed')),
 reason text,
 "expiresAt" timestamptz NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seller_prembly_house_idx ON seller_prembly_sessions ("houseId",mode,"widgetId","organisationId","createdAt" DESC);
ALTER TABLE seller_prembly_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_prembly_sessions FROM PUBLIC,owuja_runtime;
