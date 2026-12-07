// Read-only readiness check. Never logs keys or submits money-moving requests.
async function main() {
  const mode = process.env.BACHS_PAYMENTS_MODE;
  const key = process.env.BACHS_API_KEY || '';
  if (!['sandbox', 'live'].includes(mode) || !key.startsWith(mode === 'live' ? 'sk_live_' : 'sk_sandbox_')) {
    throw new Error('BACHS_PAYMENTS_MODE and BACHS_API_KEY must match (sandbox or live).');
  }
  const origin = mode === 'live' ? 'https://api.bachs.io' : 'https://sandbox-api.bachs.io';
  const response = await fetch(`${origin}/v1/accounts/me`, {
    headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Bachs account check returned HTTP ${response.status}. Check API access and key permissions.`);
  const account = await response.json();
  if (!account || typeof account.id !== 'string' || !Array.isArray(account.enabled_capabilities) ||
      account.enabled_capabilities.some(value => typeof value !== 'string')) {
    throw new Error('Unexpected Bachs account response. No readiness result was accepted.');
  }
  if (!process.env.BACHS_ACCOUNT_ID || account.id !== process.env.BACHS_ACCOUNT_ID) {
    throw new Error('BACHS_ACCOUNT_ID is missing or does not match the account for this key.');
  }
  const connect = account.enabled_capabilities.includes('connect');
  const payouts = account.enabled_capabilities.includes('payouts');
  console.log(`Environment: ${mode}`);
  console.log('Configured platform account matches: yes');
  console.log(`Connect active: ${connect ? 'yes' : 'no'}`);
  console.log(`Platform payouts active: ${payouts ? 'yes' : 'no'}`);
  console.log('This checks the platform only. Each seller still needs recipient onboarding and an approved bank destination.');
  console.log('No accounts were created and no money was transferred.');
  if (!connect) process.exitCode = 2;
}
main().catch(error => {
  // Do not emit provider bodies or transport errors that could contain credentials.
  const safe = error instanceof Error && /^(BACHS_|Bachs account check|Unexpected Bachs)/.test(error.message);
  console.error(safe ? error.message : 'Could not check Bachs. Check connectivity and configuration, then retry.');
  process.exitCode = 1;
});
