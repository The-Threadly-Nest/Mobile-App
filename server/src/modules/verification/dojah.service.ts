import { BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DatabaseService } from "../../core/database/database.service";
import { getOwnFashionHouseId } from "../../core/auth/account-identity";
import type { EndpointContext } from "../../core/http/endpoint-input";
import { dojahDecision, identityDigest, validDojahSignature } from "./dojah-proof";

export const dojahResumeSchema = z.object({ resume: z.literal(true) }).strict();
const legacyDojahStartSchema = z.object({
  firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && date < new Date();
  }, "Enter a valid date of birth as YYYY-MM-DD."), consent: z.literal(true),
}).strict();
const consentSchema = z.object({ consent: z.literal(true) }).strict();
// Select the request contract before validation so union errors cannot hide
// the actual rejected field behind a generic "check your details" message.
type DojahStartBody = z.infer<typeof legacyDojahStartSchema> | z.infer<typeof consentSchema> | z.infer<typeof dojahResumeSchema>;
export const dojahStartSchema = z.any().transform((body, context): DojahStartBody => {
  const value = body && typeof body === 'object' ? body : {};
  const schema = 'resume' in value ? dojahResumeSchema :
    ['firstName', 'lastName', 'dob'].some(key => key in value) ? legacyDojahStartSchema : consentSchema;
  const result = schema.safeParse(body);
  if (!result.success) {
    for (const issue of result.error.issues) context.addIssue({ ...issue });
    return z.NEVER;
  }
  return result.data;
});
type Session = { reference: string; houseId: string; userId: string; widgetId: string; mode: string; identityHash: string; state: string; reason: string | null; expiresAt: Date; updatedAt: Date };

@Injectable()
export class DojahService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private config() {
    const mode = process.env.DOJAH_MODE || "disabled";
    const widgetId = process.env.DOJAH_WIDGET_ID || "";
    const webhookSecret = process.env.DOJAH_WEBHOOK_SECRET || "";
    const identitySecret = process.env.DOJAH_IDENTITY_HASH_SECRET || "";
    const steps = (process.env.DOJAH_REQUIRED_STEPS || "user_data,government_data,selfie").split(",").map(step => step.trim()).filter(Boolean);
    const enabled = ["sandbox", "live"].includes(mode) && /^[A-Za-z0-9_-]{4,150}$/.test(widgetId) && webhookSecret.length >= 16 && identitySecret.length >= 32 && steps.includes("government_data") && steps.every(step => /^[a-z_]{1,40}$/.test(step));
    return { enabled, mode, widgetId, webhookSecret, identitySecret, steps };
  }
  private async current(houseId: string, mode: string, widgetId: string) {
    const rows = await this.database.identityClient.$queryRaw<Session[]>`SELECT * FROM seller_kyc_sessions WHERE "houseId"=${houseId} AND mode=${mode} AND "widgetId"=${widgetId} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`;
    return rows[0];
  }
  async status(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input), config = this.config();
    if (!config.enabled) return { enabled: false, state: "unavailable", verified: false };
    const session = await this.current(houseId, config.mode, config.widgetId);
    return { enabled: true, sandbox: config.mode === "sandbox", state: session?.state ?? "not_started",
      requiresSelfie: config.steps.includes("selfie"),
      verified: session?.state === "verified" && config.mode === "live", reason: session?.reason ?? null,
      updatedAt: session?.updatedAt ?? null, canStart: !session || session.state === "failed" || session.expiresAt < new Date() && session.state !== "verified" };
  }
  async start(input: EndpointContext<z.infer<typeof dojahStartSchema>>) {
    const houseId = getOwnFashionHouseId(input), config = this.config();
    if (!config.enabled) throw new ServiceUnavailableException("Identity verification is not configured yet. Please contact Owuja support.");
    const resume = 'resume' in input.body;
    const hash = 'firstName' in input.body ? identityDigest(input.body.firstName, input.body.lastName, input.body.dob, config.identitySecret) : 'provider-collected-v1';
    const session = await this.database.identityClient.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`kyc:${houseId}`},0))::text AS locked`;
      const previous = await tx.$queryRaw<Session[]>`SELECT * FROM seller_kyc_sessions WHERE "houseId"=${houseId} AND mode=${config.mode} AND "widgetId"=${config.widgetId} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`;
      const old = previous[0];
      if (old?.state === "verified") throw new ConflictException("This identity check is already complete.");
      if (resume) {
        if (!old || old.expiresAt <= new Date() || old.state !== 'started') throw new ConflictException('This verification cannot be resumed. Please check its current status.');
        // Dojah widget sessions expire on Dojah's side once closed/interrupted; issue a fresh reference instead of reusing an expired session.
        await tx.$executeRaw`UPDATE seller_kyc_sessions SET state='failed',reason='Verification restarted.',"updatedAt"=now() WHERE reference=${old.reference}`;
      } else if (old && old.expiresAt > new Date() && old.state !== "failed") {
        if (old.state === 'started') {
          await tx.$executeRaw`UPDATE seller_kyc_sessions SET state='failed',reason='Verification restarted.',"updatedAt"=now() WHERE reference=${old.reference}`;
        } else {
          if ('firstName' in input.body && old.identityHash !== hash) throw new ConflictException("An identity check is already in progress with different owner details. Contact Owuja support before changing them.");
          return old;
        }
      }
      const reference = randomUUID(), expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const rows = await tx.$queryRaw<Session[]>`INSERT INTO seller_kyc_sessions (reference,"houseId","userId","widgetId",mode,"identityHash","consentVersion","expiresAt") VALUES (${reference},${houseId},${input.authUserId!},${config.widgetId},${config.mode},${hash},'2026-11-27-v1',${expiresAt}) RETURNING *`;
      return rows[0];
    });
    if (!process.env.DOJAH_APP_ID || !process.env.DOJAH_PUBLIC_KEY) throw new ServiceUnavailableException('Browser verification requires DOJAH_APP_ID and DOJAH_PUBLIC_KEY on the server.');
    const url = new URL('/api/verification/dojah/browser', process.env.DOJAH_BROWSER_ORIGIN || 'https://api.owuja.com');
    if (url.protocol !== 'https:') throw new ServiceUnavailableException('Verification browser origin must use HTTPS.');
    const expires = String(Date.now() + 15 * 60 * 1000);
    const signature = createHmac('sha256', config.identitySecret).update(`browser:${session.reference}:${expires}`).digest('hex');
    url.searchParams.set('reference', session.reference); url.searchParams.set('expires', expires); url.searchParams.set('signature', signature);
    return { reference: session.reference, url: url.toString(), sandbox: config.mode === "sandbox" };
  }
  async browser(reference: string, expires: string, signature: string, statusOnly = false) {
    const config = this.config();
    if (!config.enabled || !/^\d{13}$/.test(expires) || Number(expires) <= Date.now() || !/^[a-f0-9]{64}$/.test(signature)) throw new UnauthorizedException('Verification link expired. Resume verification in Owuja.');
    const expected = createHmac('sha256', config.identitySecret).update(`browser:${reference}:${expires}`).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new UnauthorizedException('Invalid verification link.');
    const rows = await this.database.identityClient.$queryRaw<Session[]>`SELECT * FROM seller_kyc_sessions WHERE reference=${reference} AND mode=${config.mode} AND "widgetId"=${config.widgetId}`;
    const session = rows[0];
    if (!session || session.expiresAt <= new Date() || (await this.current(session.houseId, config.mode, config.widgetId))?.reference !== reference) throw new ConflictException('This session is no longer active. Return to Owuja to check its status.');
    if (statusOnly) return {state:session.state,sandbox:config.mode === 'sandbox'};
    if (session.state !== 'started') throw new ConflictException('Return to Owuja to check your verification result.');
    const appId = process.env.DOJAH_APP_ID, publicKey = process.env.DOJAH_PUBLIC_KEY;
    if (!appId || !publicKey) throw new ServiceUnavailableException('Browser verification is not configured.');
    const binding = createHmac('sha256', config.identitySecret).update(`widget:${config.mode}:${config.widgetId}:${reference}`).digest('hex');
    return {app_id:appId,p_key:publicKey,type:'custom',config:{widget_id:config.widgetId},reference_id:reference,
      metadata:{owuja_reference:reference,owuja_binding:binding}};
  }
  async webhook(raw: Buffer, signature: string) {
    const config = this.config();
    if (!config.enabled) throw new ServiceUnavailableException("Verification webhook is not configured.");
    if (!validDojahSignature(raw, signature, config.webhookSecret)) throw new UnauthorizedException("Invalid verification signature.");
    let parsed: unknown;
    try { parsed = JSON.parse(raw.toString("utf8")); } catch { throw new BadRequestException("Invalid verification event."); }
    const event = z.object({ reference_id: z.string().uuid(), widget_id: z.literal(config.widgetId), verification_status: z.string() }).passthrough().safeParse(parsed);
    if (!event.success) throw new BadRequestException("Unsupported verification event.");
    // Some provider deliveries use their own reference. Only server-issued,
    // signed metadata may associate such a delivery with an Owuja session.
    let sessionReference = event.data.reference_id;
    const metadata = z.object({owuja_reference:z.string().uuid(),owuja_binding:z.string().regex(/^[a-f0-9]{64}$/)}).passthrough().safeParse(event.data.metadata);
    if (metadata.success) {
      const expected = createHmac('sha256',config.identitySecret).update(`widget:${config.mode}:${config.widgetId}:${metadata.data.owuja_reference}`).digest();
      if (!timingSafeEqual(expected,Buffer.from(metadata.data.owuja_binding,'hex'))) throw new UnauthorizedException('Invalid verification session binding.');
      sessionReference = metadata.data.owuja_reference;
    }
    const payloadHash = createHash("sha256").update(raw).digest("hex");
    return this.database.identityClient.$transaction(async tx => {
      const sessions = await tx.$queryRaw<Session[]>`SELECT * FROM seller_kyc_sessions WHERE reference=${sessionReference} AND mode=${config.mode} AND "widgetId"=${config.widgetId} FOR UPDATE`;
      const session = sessions[0];
      // Another app's event or an unknown reference must never create a seller.
      if (!session) throw new BadRequestException("Unknown verification reference.");
      const inserted = await tx.$executeRaw`INSERT INTO seller_kyc_events (hash,reference) VALUES (${payloadHash},${session.reference}) ON CONFLICT DO NOTHING`;
      if (!inserted || ["verified", "failed"].includes(session.state)) return { received: true };
      const decision = dojahDecision(event.data, session.identityHash, config.identitySecret, config.steps);
      // Ignore late progress events after submission; do not regress review.
      if (session.state === "review" && decision.state === "started") return { received: true };
      await tx.$executeRaw`UPDATE seller_kyc_sessions SET state=${decision.state},reason=${decision.reason},"updatedAt"=now() WHERE reference=${session.reference}`;
      return { received: true };
    });
  }
}
