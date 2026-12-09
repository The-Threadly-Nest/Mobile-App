# Seller payout account setup

Implemented in sandbox only. This creates recipient accounts and bank destinations;
it does not send transfers or payouts and does not enable live payments.

## Deploy

1. Deploy the server migration using the existing Railway pre-deploy command
   `npm run db:deploy`. Migration: `20261207000000_seller_payout_accounts`.
2. Keep `BACHS_PAYMENTS_MODE=sandbox`, a matching `sk_sandbox_` API key and
   `BACHS_ACCOUNT_ID`. The key needs connected-account read/write, payout
   read/write and reference-bank read access. No secret belongs in the app.
3. Keep Prembly sandbox mode and the configured widget. Recipient creation requires
   the latest matching Prembly session to be verified, and the seller email verified.
4. Deploy the mobile changes. Profile → Payment details opens the existing popup.
   Seller selects Individual or Company, consents, selects a provider-listed bank
   and supplies a ten-digit number. Bachs returns the account name; it is not editable.
5. Outstanding Bachs requirements open hosted onboarding. Returning to Owuja only
   refreshes server/provider status; it never marks the seller verified.

## Safety and recovery

Bindings are scoped to house, sandbox and platform account, stored in private
RLS tables unavailable to PUBLIC/runtime. Account and bank writes claim a durable
operation before calling Bachs and have no automatic retries. If a request times
out, support must reconcile it using that operation's idempotency key and provider
records before repairing the binding. Never delete the claim to blindly retry.
No reconciliation tool or automatic retry worker is included in this step.

Bank destinations belong to the server-bound connected account, not Owuja's own
bank account. Readiness requires current transfers/payouts capabilities, a usable
provider destination and a match to current saved bank fields. Existing invoice
details alone do not establish a verified destination. Legacy bank edits invalidate
this match until the destination is registered again.

## Still required for release

- Decide whether Owuja's existing 10% commission remains or is removed entirely.
  Never deduct it twice. No commission policy was changed by this step.
- Confirm account-specific bank payout fees; the FX quote endpoint does not quote
  same-currency fees. Do not silently assume the published default fee.
- A durable transfer/payout execution ledger, fresh settlement/refund/dispute
  checks, new amount/destination-bound password/email approval and reconciliation
  of uncertain provider writes and final paid/failed statuses.
- Sandbox end-to-end tests and isolation of test/live collections before live rollout.

The current admin review still records approval only (`approved_held`).
