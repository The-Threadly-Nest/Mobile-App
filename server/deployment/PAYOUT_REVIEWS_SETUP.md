# Platform payout reviews

## What is implemented

`/admin/payouts` in the existing Next.js web app lists payment activity from the
latest 100 orders, showing merchandise, Owuja's 10% commission, actual processing
fees and seller earnings. VAT stays outside seller earnings. Estimated fees
cannot be approved. This is an internal review queue, **not a bank payout queue**.

Only a verified platform admin whose email is in `PLATFORM_ADMIN_EMAILS` can use
the API. The admin re-enters their password before requesting an email code.
Codes expire after five minutes, allow five attempts, are single-use and are
HMAC-bound to the order snapshot, administrator and bearer session. Requesting a
new code revokes previous active codes for that order. Failed code attempts are
committed. Codes and passwords are not logged or stored in plaintext.

Reviews use unique order keys, transaction locks and immutable audit records.
Unconfirmed collection, cancellation requests, incomplete/mixed-currency payment
attempts and missing actual fees block approval. Changing the snapshot invalidates
the review. Approval records are `approved_held`; **no Bachs transfer/payout is
called, and no approval is reported as paid**.

## Deployment

1. Set a new random `PAYOUT_APPROVAL_SECRET` (at least 32 characters) on the server.
   Do not reuse JWT, Bachs, Prembly or webhook secrets. Do not put it in Next public
   variables or mobile code. Rotating it invalidates pending codes.
2. Configure existing `RESEND_API_KEY`, verified `EMAIL_FROM`, and
   `PLATFORM_ADMIN_EMAILS`. The recipient is the authenticated verified admin's
   database email; the request cannot select an email address.
3. Deploy committed migrations using the existing `npm run db:deploy`
   pre-deploy command. Migration `20261127120000_payout_reviews` creates private
   review, challenge and audit tables. The privileged identity DB role needs access;
   `owuja_runtime` and PUBLIC must not have access. No migration was run by this change.
4. Deploy server and web. Existing web `API_BASE_URL` and `WEB_PROXY_SECRET` settings
   apply. Visit `/admin/payouts`. Login uses the existing auth endpoint.
5. Test using sandbox orders with actual fee evidence and explicit customer
   collection confirmation. Check wrong/expired codes, reused codes, changed
   amounts, unauthorised roles and an email-provider failure. No production
   transactions or approval emails were sent during local implementation.

## Required before enabling real payouts

- Bachs-approved platform Connect access and per-seller recipient onboarding.
- Verified, server-owned seller-account/destination bindings, identity status and
  bank ownership. Existing invoice bank fields are NOT verification evidence.
- Fresh provider settlement, refund and dispute checks and verified webhook
  handling with reconciliation. Missing evidence must block releases.
- Disable automatic payouts/manual seller withdrawal bypasses as applicable.
- Agree bank-payout fee allocation and approval limits; don't silently subtract
  an additional payout fee or assume it is included in processing fees.
- A durable transfer/payout execution ledger, distinct provider idempotency keys,
  one-time claims, reconciliation of uncertain writes, and final paid/failed states.
  Apply checks BEFORE the first transfer out of Owuja's balance.
- Strong MFA and/or independent second approval for higher-risk releases.

Do not wire `approved_held` straight to a transfer call. Fresh verified account,
destination and settlement evidence must become part of a new release snapshot,
and a new approval must be obtained. The current code deliberately exposes no
money-moving endpoint or flag that bypasses these missing prerequisites.
