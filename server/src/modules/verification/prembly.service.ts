import { BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseService } from '../../core/database/database.service';
import { getOwnFashionHouseId } from '../../core/auth/account-identity';
import type { EndpointContext } from '../../core/http/endpoint-input';
import { confirmedPremblyResult, equalProof, premblyReference, sessionBinding, validPremblySignature } from './prembly-proof';

export const premblyStartSchema = z.object({ consent: z.literal(true) }).strict();
export const premblyResumeSchema = z.object({ resume: z.literal(true) }).strict();
type Session = { reference: string; houseId: string; userId: string; widgetId: string; organisationId: string; mode: string; state: string; reason: string | null; providerSessionId: string | null; expiresAt: Date; updatedAt: Date };

@Injectable()
export class PremblyService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private config() {
    const mode = process.env.PREMBLY_MODE || 'disabled', widget = process.env.PREMBLY_WIDGET_ID || '';
    const publicKey = process.env.PREMBLY_PUBLIC_KEY || '';
    const secret = process.env.PREMBLY_SECRET_KEY || '', organisation = process.env.PREMBLY_ORGANISATION_ID || '';
    const bindingSecret = process.env.PREMBLY_BINDING_SECRET || '';
    const prefix = mode === 'live' ? 'live' : 'test';
    const enabled = ['sandbox','live'].includes(mode) && /^[A-Za-z0-9_-]{4,150}$/.test(widget) &&
      publicKey.startsWith(prefix + '_pk_') && secret.startsWith(prefix + '_sk_') &&
      /^[A-Za-z0-9_-]{4,150}$/.test(organisation) && bindingSecret.length >= 32 && process.env.PREMBLY_KYC_POLICY === 'nin-or-bvn-face-liveness-v1';
    return { enabled, mode, widget, publicKey, secret, organisation, bindingSecret };
  }
  private async current(houseId: string) {
    const c = this.config();
    return (await this.database.identityClient.$queryRaw<Session[]>`SELECT * FROM seller_prembly_sessions WHERE "houseId"=${houseId} AND mode=${c.mode} AND "widgetId"=${c.widget} AND "organisationId"=${c.organisation} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`)[0];
  }
  async status(input: EndpointContext<unknown>) {
    const c = this.config();
    if (!c.enabled) return {enabled:false,state:'unavailable',verified:false};
    let session = await this.current(getOwnFashionHouseId(input));
    if (session?.providerSessionId && session.state === 'review' && session.expiresAt > new Date()) {
      const claimed=await this.database.identityClient.$executeRaw`UPDATE seller_prembly_sessions SET "lastCheckedAt"=now() WHERE reference=${session.reference} AND ("lastCheckedAt" IS NULL OR "lastCheckedAt" < now()-interval '60 seconds')`;
      if (claimed) {
        await this.confirm(session.providerSessionId,session.reference);
        session=await this.current(session.houseId);
      }
    }
    return {enabled:true,sandbox:c.mode==='sandbox',state:session?.state ?? 'not_started',verified:session?.state==='verified' && c.mode==='live',
      requiresSelfie:true,reason:session?.reason ?? null,canStart:!session || session.state==='failed' || session.expiresAt < new Date() && session.state!=='verified'};
  }
  async start(input: EndpointContext<z.infer<typeof premblyStartSchema> | z.infer<typeof premblyResumeSchema>>) {
    const c = this.config(), houseId = getOwnFashionHouseId(input);
    if (!c.enabled) throw new ServiceUnavailableException('Identity verification is not configured yet. Please contact support.');
    const session = await this.database.identityClient.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`prembly:${houseId}`},0))::text`;
      const old = (await tx.$queryRaw<Session[]>`SELECT * FROM seller_prembly_sessions WHERE "houseId"=${houseId} AND mode=${c.mode} AND "widgetId"=${c.widget} AND "organisationId"=${c.organisation} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`)[0];
      if (old?.state === 'verified') throw new ConflictException('Your identity check is already complete.');
      if (old && old.expiresAt > new Date() && old.state !== 'failed') return old;
      if ('resume' in input.body) throw new ConflictException('This session has expired. Please start verification again.');
      const reference = randomUUID(), expiresAt = new Date(Date.now()+86400000);
      return (await tx.$queryRaw<Session[]>`INSERT INTO seller_prembly_sessions (reference,"houseId","userId","widgetId","organisationId",mode,"consentVersion","expiresAt") VALUES (${reference},${houseId},${input.authUserId!},${c.widget},${c.organisation},${c.mode},'2026-12-08-prembly-v1',${expiresAt}) RETURNING *`)[0];
    });
    const url = new URL('/api/verification/prembly/browser', process.env.PREMBLY_BROWSER_ORIGIN || 'https://api.owuja.com');
    if (url.protocol !== 'https:' || url.username || url.password) throw new ServiceUnavailableException('Verification requires a secure browser origin.');
    const expires = String(Date.now()+900000);
    url.searchParams.set('reference',session.reference); url.searchParams.set('expires',expires);
    url.searchParams.set('signature',createHmac('sha256',c.bindingSecret).update(`browser:${session.reference}:${expires}`).digest('hex'));
    return {reference:session.reference,url:url.href,sandbox:c.mode==='sandbox',sdk:await this.options(session)};
  }
  async browser(reference: string, expires: string, signature: string) {
    const c = this.config();
    if (!c.enabled || !z.string().uuid().safeParse(reference).success || !/^\d{13}$/.test(expires) || +expires <= Date.now() || +expires > Date.now()+900000 ||
      !equalProof(signature,createHmac('sha256',c.bindingSecret).update(`browser:${reference}:${expires}`).digest('hex'))) throw new UnauthorizedException('Verification link expired. Resume from Owuja.');
    const session = (await this.database.identityClient.$queryRaw<Session[]>`SELECT * FROM seller_prembly_sessions WHERE reference=${reference} AND mode=${c.mode} AND "widgetId"=${c.widget} AND "organisationId"=${c.organisation}`)[0];
    if (!session || session.expiresAt <= new Date() || (await this.current(session.houseId))?.reference !== reference) throw new ConflictException('This session is no longer active. Return to Owuja.');
    return session;
  }
  async options(session: Session) {
    const c=this.config();
    const user = await this.database.identityClient.user.findUnique({where:{id:session.userId},select:{name:true,email:true}});
    const names = user?.name?.trim().split(/\s+/) || [];
    if (!user?.email || names.length < 2) throw new BadRequestException('Add your first and last name to your profile before verifying.');
    const binding=sessionBinding(c.bindingSecret,session.reference,c.mode,c.widget,c.organisation);
    return {merchant_key:c.publicKey,config_id:c.widget,first_name:names[0],last_name:names.slice(1).join(' '),email:user.email,user_ref:`${session.reference}.${binding}`,is_test:c.mode==='sandbox',
      metadata:{owuja_reference:session.reference,owuja_binding:binding}};
  }
  async confirmForSeller(input: EndpointContext<{reference:string;sessionId:string}>) {
    const houseId=getOwnFashionHouseId(input), current=await this.current(houseId);
    if (!current || current.reference!==input.body.reference || current.userId!==input.authUserId) throw new UnauthorizedException('Verification session does not match your account.');
    await this.confirm(input.body.sessionId,current.reference);
    return this.status(input);
  }
  async confirm(id: string, expectedReference?: string) {
    if (!/^[A-Za-z0-9_-]{4,150}$/.test(id)) throw new BadRequestException('Invalid verification session.');
    const c=this.config();
    if (!c.enabled) throw new ServiceUnavailableException('Verification is not configured.');
    const response = await fetch(`https://api.prembly.com/api/v1/checker-widget/sdk/sessions/${encodeURIComponent(id)}/`,{
      headers:{'x-api-key':c.secret,'x-organisation-id':c.organisation},redirect:'error',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new ServiceUnavailableException('The verification result could not be confirmed. Please check again shortly.');
    const payload = await response.json();
    const reference=premblyReference(payload);
    if (!reference || expectedReference && reference!==expectedReference) throw new BadRequestException('Verification session does not match.');
    const session=(await this.database.identityClient.$queryRaw<Session[]>`SELECT * FROM seller_prembly_sessions WHERE reference=${reference} AND mode=${c.mode} AND "widgetId"=${c.widget} AND "organisationId"=${c.organisation}`)[0];
    if (!session) return {received:true};
    const decision=confirmedPremblyResult(payload,{id,reference,binding:sessionBinding(c.bindingSecret,reference,c.mode,c.widget,c.organisation),widget:c.widget});
    if (!decision) throw new UnauthorizedException('Verification evidence does not match this session.');
    await this.database.identityClient.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`prembly:${session.houseId}`},0))::text`;
      const latest=(await tx.$queryRaw<Session[]>`SELECT * FROM seller_prembly_sessions WHERE "houseId"=${session.houseId} AND mode=${c.mode} AND "widgetId"=${c.widget} AND "organisationId"=${c.organisation} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`)[0];
      if (latest?.reference!==reference || latest.expiresAt<=new Date() || latest.state==='verified') return;
      if (latest.providerSessionId && latest.providerSessionId!==id) throw new ConflictException('Another provider session is already linked.');
      await tx.$executeRaw`UPDATE seller_prembly_sessions SET "providerSessionId"=${id},state=${decision.state},reason=${decision.reason},"lastCheckedAt"=now(),"updatedAt"=now() WHERE reference=${reference}`;
    });
    return {received:true};
  }
  async webhook(raw: Buffer, signature: string) {
    const c=this.config();
    if (!c.enabled) throw new ServiceUnavailableException('Verification webhook is not configured.');
    if (!validPremblySignature(raw,signature,c.publicKey)) throw new UnauthorizedException('Invalid verification signature.');
    let body: unknown;
    try {body=JSON.parse(raw.toString('utf8'));} catch {throw new BadRequestException('Invalid verification event.');}
    const event=z.object({data:z.object({widget_info:z.object({session_id:z.string()})}).passthrough()}).passthrough().safeParse(body);
    if (!event.success) return {received:true};
    // A public-key HMAC is not authentication. Always re-fetch using the secret key.
    return this.confirm(event.data.data.widget_info.session_id);
  }
}
