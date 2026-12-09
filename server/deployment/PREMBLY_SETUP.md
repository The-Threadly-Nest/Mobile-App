# Prembly seller identity verification

Uses `react-native-identity-kyc@1.1.1` with the dashboard's legacy `merchant_key`
(API public key), `config_id`, user details and server-bound `user_ref` contract.
The app retains Owuja's consent and button UI and opens the SDK automatically.
The SDK owns its camera modal; completion closes it and asks the server to confirm.
Identity widget integration (SDK Setup), not the Workflow SDK. Configure a widget
with Nigerian NIN or BVN lookup, selfie liveness and face matching REQUIRED. Do not
enable a name/email-only success path. Review the actual check evidence in sandbox.

## Railway server variables

```
PREMBLY_MODE=sandbox
PREMBLY_WIDGET_ID=<Widget ID from SDK Setup>
PREMBLY_PUBLIC_KEY=<test_pk_... API Integrations public key>
PREMBLY_SECRET_KEY=<test_sk_... API Integrations secret key>
PREMBLY_ORGANISATION_ID=<Organisation ID>
PREMBLY_BINDING_SECRET=<new random secret of at least 32 characters>
PREMBLY_KYC_POLICY=nin-or-bvn-face-liveness-v1
PREMBLY_BROWSER_ORIGIN=https://api.owuja.com
```

Set the policy value only AFTER requiring ID, liveness and matching on the widget.
The `wdgt_...` Widget Key belongs to the newer Checker SDK and is NOT required by
this legacy React Native integration. Use the API Public Key for `merchant_key`.
No secret goes
in Expo public variables, browser HTML or chat. Mode and test/live key prefixes must
agree. To use production KYC, use live mode and live keys with a production widget;
this DOES NOT activate live bank payouts. Payment/KYC modes must match for payout
eligibility, and the bank setup transport remains sandbox-only.

Widget fields:
- Brand: Owuja
- Description: Verify your identity to receive payments on Owuja.
- Theme: #F96951
- Redirect: https://api.owuja.com/api/verification/prembly/return
- Webhook: https://api.owuja.com/api/verification/prembly/webhook

The API base origin must match the mobile API base for the web browser fallback.
Do not set a different browser origin until routing and the allowlist are updated.

## Deploy and cleanup

Run the normal server pre-deploy command `npm run db:deploy` before starting the new
server. Migration `20261208000000_prembly_verification` deletes only the old
provider's SANDBOX KYC sessions and their event rows. This is permanent unless you
restore a database backup. It retains live audit rows, orders, payments, bank
accounts and payout records. Do not edit historical migrations or drop the old
tables. The new integration uses separate private `seller_prembly_sessions` rows.

Deploy/rebuild the mobile app; old builds use retired routes and need an update.
Remove all old DOJAH_* variables and the old webhook subscription after deployment.
No remote data has been deleted merely by changing this repository.

## Evidence and safety

Webhook HMAC is base64 SHA256 of the RAW body with the API public key. Because the
key is public, this is NOT sufficient authentication. Every result is fetched via
the secret-key session lookup endpoint with the organisation header. Owuja requires
the exact session ID, signed Owuja metadata OR signed native `user_ref`, and the configured widget ID from that
authenticated response, and accepts only VERIFIED. Unsupported result shapes or
missing widget evidence cannot silently approve a seller. If the provider omits
widget_info/config_id in lookup, leave the seller under review and obtain the real
redacted response contract from Prembly before changing validation. Never approve
from callback status, webhook status or email/name matching alone.

Native `user_ref` includes a random Owuja reference and a server HMAC scoped to
mode, widget and organisation. A plain user ID/email is never accepted as binding.
The server checks current seller ownership on authenticated confirmation requests.
Only reference, consent version, mode, widget/organisation ID, provider session ID
and decision are persisted. No raw ID number, selfie, document, provider payload
or signed image link is stored or logged. Replay/late deliveries cannot verify an
obsolete session or regress an already verified session. Unique provider session IDs
prevent reusing a check for another seller. Signed browser links expire in 15 minutes;
verification attempts expire after 24 hours. Resume returns a current Owuja attempt;
exact provider-side step resumption is not assumed.

## Acceptance checks before production

1. With settings missing, the app shows verification unavailable, not success.
2. Unverified seller starts, consents, completes ID, face match and camera capture.
3. SDK completion/redirect alone does NOT approve the seller.
4. The signed webhook causes a secret-key lookup and a matching decision.
5. Native SDK closes and the app refreshes authenticated status. Browser fallback
   returns via owuja://identity-verification.
6. A sandbox pass never becomes a live verification; existing withdrawal holds stay.
7. Test rejected identity, review, invalid signature, duplicated webhook, wrong
   widget/reference, expired link, provider outage and old mobile builds.

Run `node --test tests/prembly-verification.test.cjs` from server for proof tests.
Provider/device acceptance requires real sandbox credentials and has not been run
by this implementation.

After `npm ci` in app-mobile, the postinstall script applies the pinned SDK safety
patch: URL encoding, no payload logging, strict Prembly navigation/message origins,
camera/media props, load error and Android-back handling. Do not update the SDK
without reviewing/retesting that patch. Existing camera/microphone app permissions
are retained. Run `node --test scripts/patch-prembly-sdk.test.cjs` in app-mobile.
`react-native.config.js` excludes only this package's unused template native modules
from autolinking; the real `react-native-webview` dependency remains linked. The SDK
is a JavaScript WebView wrapper, not an independent native camera implementation.

Official contracts:
https://docs.prembly.com/guides/developers/sdk/web
https://docs.prembly.com/guides/developers/sdk/backend-webhooks
https://docs.prembly.com/guides/developers/webhooks/verifying
