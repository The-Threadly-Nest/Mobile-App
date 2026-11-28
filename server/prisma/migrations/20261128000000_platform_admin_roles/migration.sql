CREATE TABLE platform_admin_memberships (
 "userId" text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role IN ('superadmin','admin')),
 active boolean NOT NULL DEFAULT true,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform_admin_audit (
 id text PRIMARY KEY,
 "actorId" text NOT NULL,
 "targetId" text NOT NULL,
 action text NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_admin_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_admin_memberships,platform_admin_audit FROM PUBLIC,owuja_runtime;
