# Dojah seller identity verification

This integration verifies the fashion-house owner's identity. It does not enable
Bachs payouts, verify business registration, or impose a new checkout gate.

## Configure Dojah (start in sandbox)

1. Complete Dojah compliance and obtain access to the checks you need.
2. Create/publish an EasyOnboard flow for Nigeria. Enable consent, User Data,
   Government Data (NIN or BVN), name/DOB matching, Duplicate ID detection, and
   selfie/liveness. Require failures to fail or go to review, not auto-approve.
3. Brand the flow with white surfaces, mocha `#453332`, tomato `#F96951`, pill
   buttons and Instrument Sans if available. Dojah owns its widget's appearance;
   configure its Appearance tab, rather than injecting CSS into identity pages.
4. Set the confirmation redirect to
   `https://api.owuja.com/api/verification/dojah/return`.
5. Under Developers > Webhooks subscribe `kyc_widget` to
   `https://api.owuja.com/api/verification/dojah/webhook`.
6. Copy the subscription's webhook Secret, NOT an API key, into Railway.

## Railway server variables

```dotenv
DOJAH_MODE=sandbox
DOJAH_WIDGET_ID=<published sandbox widget ID>
DOJAH_APP_ID=<Dojah app ID for this widget>
DOJAH_PUBLIC_KEY=<Dojah public key, never the secret API key>
DOJAH_BROWSER_ORIGIN=https://api.owuja.com
DOJAH_WEBHOOK_SECRET=<subscription signing secret>
DOJAH_IDENTITY_HASH_SECRET=<independent random secret of at least 32 characters>
DOJAH_REQUIRED_STEPS=user_data,government_data,selfie
```

Do not put secrets in `EXPO_PUBLIC_*`, commit them, or paste them into chat.
For a deliberate NIN/BVN-only flow, configure both the provider and
`DOJAH_REQUIRED_STEPS=user_data,government_data` consistently. A number lookup
alone is weaker than matching a live person to the registry photo.

Deploy with the existing `npm run db:deploy` pre-deploy command. It applies
`20261127000000_seller_identity_verification`. Rebuild the mobile APK with
`npx eas-cli build -p android --profile preview` for camera permissions.
The app uses the existing react-native-webview, no new native SDK dependency.

## Test before production

- Unconfigured server shows unavailable, not a false verification badge.
- Only a fashion-house admin may start/read their own verification.
- Consent and legal owner name/DOB are required. Identifiers are entered only
  into Dojah, not Owuja's form.
- Start/resume reuses one session for 24 hours; double taps do not create two.
- Wrong signatures, unknown references and wrong widget IDs are rejected.
- Browser completion/return never approves a seller.
- Completed + failed/missing required checks does not verify a seller.
- A government-verified name/DOB mismatch goes to review.
- Replayed webhook bodies do not repeat updates. Older sessions cannot become
  the current result after a retry.
- Sandbox passes display 'Test verification passed' and `verified=false`.
- Test camera, liveness, document upload and redirect on a physical APK.
- Review captures/checks and confirm Dojah's webhook payload shape on your flow;
  unrecognised evidence fails closed into review.

Go live only with Dojah production approval, a production flow/subscription and
an updated privacy/retention policy. Set DOJAH_MODE=live and replace the widget
and webhook secret. Do not relabel sandbox results as live verification.

## Data and limitations

Private RLS tables store opaque owner/house IDs, session reference, consent
version/time, keyed identity hashes, status/reason, and webhook body hashes.
Raw webhook bodies, ID numbers, images, document URLs and API keys are not saved.
Provider-hosted files are deliberately not downloaded.

Terminal webhook results are not overwritten by older progress/replays. A
provider-side correction to a terminal outcome currently needs Owuja support;
there is no mobile override. Automated collection/payout enforcement and an
admin review console remain separate rollout work.

Source documentation:
- https://docs.dojah.io/api-reference/widget-sdks/react-native
- https://docs.dojah.io/api-reference/core-concepts/webhooks-signatures
- https://docs.dojah.io/api-reference/hosted-flows-easyonboard/flow-results-webhooks
