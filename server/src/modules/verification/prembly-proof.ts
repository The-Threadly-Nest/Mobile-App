import { createHmac, timingSafeEqual } from 'node:crypto';

export function equalProof(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function sessionBinding(secret: string, reference: string, mode: string, widget: string, organisation: string) {
  return createHmac('sha256', secret).update(JSON.stringify(['prembly', reference, mode, widget, organisation])).digest('hex');
}
export function validPremblySignature(raw: Buffer, signature: string, publicKey: string) {
  return equalProof(signature, createHmac('sha256', publicKey).update(raw).digest('base64'));
}

const record = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
export function premblyUserReference(payload: unknown): string | null {
  const result=record(record(payload).response), data=record(result.data);
  const metadata=record(result.metadata ?? data.metadata), widget=record(result.widget_info ?? data.widget_info);
  const value=result.user_ref ?? metadata.user_ref ?? widget.reference;
  return typeof value==='string' ? value : null;
}
export function premblyReference(payload: unknown): string | null {
  const result=record(record(payload).response), metadata=record(result.metadata ?? record(result.data).metadata);
  const reference=metadata.owuja_reference ?? premblyUserReference(payload)?.split('.')[0];
  return typeof reference==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(reference) ? reference : null;
}
// Only use this on a response fetched with our SECRET key, never a callback or webhook body.
export function confirmedPremblyResult(payload: unknown, expected: { id: string; reference: string; binding: string; widget: string }) {
  const envelope = record(payload), result = record(envelope.response);
  const data = record(result.data), widget = record(result.widget_info ?? data.widget_info);
  const metadata = record(result.metadata ?? data.metadata);
  const id = result.session_id ?? widget.session_id;
  const metadataMatches=metadata.owuja_reference===expected.reference && typeof metadata.owuja_binding==='string' && equalProof(metadata.owuja_binding,expected.binding);
  const userReference=premblyUserReference(payload);
  const nativeMatches=!!userReference && equalProof(userReference,`${expected.reference}.${expected.binding}`);
  if (envelope.status !== true || id !== expected.id || !metadataMatches && !nativeMatches) return null;
  // Do not let someone run a weaker widget and reuse an Owuja reference.
  if ((widget.config_id ?? widget.widget_id ?? result.config_id ?? result.widget_id) !== expected.widget) {
    return { state: 'review', reason: 'The verification configuration could not be confirmed. Please contact support.' };
  }
  const status = result.verification_status ?? record(result.verification).status;
  if (status === 'VERIFIED') return { state: 'verified', reason: null };
  if (['NOT-VERIFIED', 'FAILED', 'REJECTED'].includes(status)) return { state: 'failed', reason: 'Your identity check was unsuccessful. Please try again.' };
  return { state: 'review', reason: 'Your identity check is still being reviewed.' };
}
