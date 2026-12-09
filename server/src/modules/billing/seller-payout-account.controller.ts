import { ConflictException, Controller, Get, Header, Inject, Injectable, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseService } from '../../core/database/database.service';
import { SessionGuard, RolesGuard, AllowedRoles } from '../../core/auth/access.guards';
import { getOwnFashionHouseId } from '../../core/auth/account-identity';
import { RequestInput, type EndpointContext, type ValidatedInput } from '../../core/http/endpoint-input';
import { EndpointRateGuard, RateLimit } from '../../core/http/endpoint-rate.guard';
import { BachsSandboxClient } from './bachs-client';

const createSchema = { body: z.object({ consent: z.literal(true), entityType: z.enum(['individual','company']) }).strict() };
const bankSchema = { body: z.object({ bankCode: z.string().regex(/^\d{2,10}$/), accountNumber: z.string().regex(/^\d{10}$/) }).strict() };
type Binding = { accountId: string | null; operationId: string; entityType: string; destinationRecordId: string | null };
const providerId = z.string().regex(/^[A-Za-z0-9_-]{1,150}$/);
const destinationSchema = z.object({ id: providerId, type: z.literal('bank_account'), currency: z.literal('NGN'), is_usable: z.boolean(), bank_code: z.string(), account_number: z.string(), account_name: z.string().min(1), bank_name: z.string().min(1) });
const fingerprint = (code: string, number: string) => createHash('sha256').update(JSON.stringify([code,number])).digest('hex');

@Injectable()
export class SellerPayoutAccountService {
  private provider = new BachsSandboxClient();
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private scope() {
    if (process.env.BACHS_PAYMENTS_MODE !== 'sandbox' || !process.env.BACHS_API_KEY?.startsWith('sk_sandbox_') || !process.env.BACHS_ACCOUNT_ID) throw new ServiceUnavailableException('Payout account setup is not configured.');
    return process.env.BACHS_ACCOUNT_ID;
  }
  private async binding(houseId: string) {
    const platform = this.scope();
    return (await this.database.identityClient.$queryRaw<Binding[]>`SELECT "accountId","operationId","entityType","destinationRecordId" FROM seller_payout_accounts WHERE "houseId"=${houseId} AND mode='sandbox' AND "platformId"=${platform}`)[0];
  }
  async banks() {
    this.scope();
    return z.object({ country: z.literal('NG'), banks: z.array(z.object({ code: z.string().regex(/^\d{2,10}$/), name: z.string().min(1) })) }).parse(await this.provider.request('/v1/reference/banks'));
  }
  async status(houseId: string) {
    const binding = await this.binding(houseId);
    if (!binding?.accountId) return { accountCreated: false, ready: false, bank: null, requirementsPending: false, setupPending: !!binding };
    const account = z.object({ id: providerId, capabilities: z.record(z.string(), z.unknown()).nullish() }).parse(await this.provider.request(`/v1/accounts/${binding.accountId}`));
    if (account.id !== binding.accountId) throw new ConflictException('Payout account verification did not match.');
    const active = (key: string) => z.object({ status: z.literal('active') }).safeParse(account.capabilities?.[key]).success;
    const capabilitiesReady = active('transfers') && active('payouts');
    const platform = this.scope();
    const house = await this.database.identityClient.fashionHouse.findUnique({ where: {id:houseId}, select: {accountNumber:true,bankName:true,accountName:true} });
    const rows = await this.database.identityClient.$queryRaw<Array<{destinationId:string|null;bankCode:string;accountNumber:string}>>`SELECT "destinationId","bankCode","accountNumber" FROM seller_payout_destinations WHERE id=${binding.destinationRecordId || ''} AND "houseId"=${houseId} AND mode='sandbox' AND "platformId"=${platform} AND "accountId"=${binding.accountId}`;
    const row = rows[0];
    if (!row?.destinationId) return {accountCreated:true,ready:false,bank:null,requirementsPending:!capabilitiesReady,setupPending:!!row};
    const bank = destinationSchema.parse(await this.provider.request(`/v1/payouts/destinations/${row.destinationId}`, {accountId:binding.accountId}));
    if (bank.id !== row.destinationId || bank.bank_code !== row.bankCode || bank.account_number !== row.accountNumber) throw new ConflictException('Bank destination verification did not match.');
    const matches = house?.accountNumber === bank.account_number && house?.bankName === bank.bank_name && house?.accountName === bank.account_name;
    return {accountCreated:true,ready:capabilitiesReady && bank.is_usable && matches,requirementsPending:!capabilitiesReady,bank:{bankName:bank.bank_name,accountName:bank.account_name,accountLast4:bank.account_number.slice(-4)},setupPending:false};
  }
  async create(input: ValidatedInput<typeof createSchema>) {
    const houseId = getOwnFashionHouseId(input), platform = this.scope();
    if (process.env.PREMBLY_MODE !== 'sandbox' || !process.env.PREMBLY_WIDGET_ID || !process.env.PREMBLY_ORGANISATION_ID || process.env.PREMBLY_KYC_POLICY !== 'nin-or-bvn-face-liveness-v1') throw new ConflictException('Complete identity verification first.');
    const kyc = await this.database.identityClient.$queryRaw<Array<{state:string}>>`SELECT state FROM seller_prembly_sessions WHERE "houseId"=${houseId} AND mode='sandbox' AND "widgetId"=${process.env.PREMBLY_WIDGET_ID} AND "organisationId"=${process.env.PREMBLY_ORGANISATION_ID} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`;
    if (kyc[0]?.state !== 'verified') throw new ConflictException('Complete identity verification first.');
    const house = await this.database.identityClient.fashionHouse.findFirst({where:{id:houseId,adminId:input.authUserId!},select:{shopName:true,currency:true}});
    const user = await this.database.identityClient.user.findUnique({where:{id:input.authUserId!},select:{email:true,emailVerifiedAt:true}});
    if (!house || house.currency !== 'NGN' || !user?.emailVerifiedAt) throw new ConflictException('A verified seller email and an NGN fashion house are required.');
    const prior = await this.binding(houseId);
    if (prior) {
      if (prior.entityType !== input.body.entityType) throw new ConflictException('This recipient was created with a different account type. Contact support.');
      if (!prior.accountId) throw new ConflictException('Recipient setup is awaiting reconciliation. Do not create another recipient.');
      return this.status(houseId);
    }
    const own = z.object({id:providerId,enabled_capabilities:z.array(z.string())}).parse(await this.provider.request('/v1/accounts/me'));
    if (own.id !== platform || !own.enabled_capabilities.includes('connect')) throw new ConflictException('Platform Connect access is not active.');
    const operation = randomUUID();
    const claimed = await this.database.identityClient.$executeRaw`INSERT INTO seller_payout_accounts ("houseId",mode,"platformId","entityType","operationId","consentedBy") VALUES (${houseId},'sandbox',${platform},${input.body.entityType},${operation},${input.authUserId!}) ON CONFLICT DO NOTHING`;
    if (!claimed) throw new ConflictException('Recipient setup is already in progress.');
    // Claim commits before I/O. A timeout is never retried with a new key/account.
    const account = z.object({id:providerId}).parse(await this.provider.request('/v1/accounts', {idempotencyKey:operation,body:{contact_email:user.email,display_name:house.shopName,country:'NG',entity_type:input.body.entityType,dashboard:'none',configuration:{recipient:{capabilities:{transfers:{requested:true},payouts:{requested:true}}}}}}));
    await this.database.identityClient.$executeRaw`UPDATE seller_payout_accounts SET "accountId"=${account.id} WHERE "houseId"=${houseId} AND mode='sandbox' AND "platformId"=${platform} AND "operationId"=${operation} AND "accountId" IS NULL`;
    return this.status(houseId);
  }
  async saveBank(input: ValidatedInput<typeof bankSchema>) {
    const houseId = getOwnFashionHouseId(input), platform = this.scope(), binding = await this.binding(houseId);
    if (!binding?.accountId) throw new ConflictException('Set up your payout recipient first.');
    const banks = await this.banks();
    if (!banks.banks.some(bank=>bank.code===input.body.bankCode)) throw new ConflictException('Select a supported bank.');
    const key = fingerprint(input.body.bankCode,input.body.accountNumber), operation = randomUUID();
    const claimed = await this.database.identityClient.$executeRaw`INSERT INTO seller_payout_destinations (id,"houseId",mode,"platformId","accountId",fingerprint,"bankCode","accountNumber") VALUES (${operation},${houseId},'sandbox',${platform},${binding.accountId},${key},${input.body.bankCode},${input.body.accountNumber}) ON CONFLICT DO NOTHING`;
    const row = (await this.database.identityClient.$queryRaw<Array<{id:string;destinationId:string|null}>>`SELECT id,"destinationId" FROM seller_payout_destinations WHERE "houseId"=${houseId} AND mode='sandbox' AND "platformId"=${platform} AND fingerprint=${key}`)[0];
    if (!claimed && !row?.destinationId) throw new ConflictException('Bank setup is awaiting reconciliation. Do not submit another account.');
    const bank = destinationSchema.parse(claimed
      ? await this.provider.request('/v1/payouts/destinations',{accountId:binding.accountId,idempotencyKey:operation,body:{type:'bank_account',currency:'NGN',bank_code:input.body.bankCode,account_number:input.body.accountNumber}})
      : await this.provider.request(`/v1/payouts/destinations/${row.destinationId}`,{accountId:binding.accountId}));
    if (bank.bank_code!==input.body.bankCode || bank.account_number!==input.body.accountNumber) throw new ConflictException('Bank destination verification did not match.');
    await this.database.identityClient.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`seller-bank:${houseId}`},0))::text`;
      await tx.$executeRaw`UPDATE seller_payout_destinations SET "destinationId"=${bank.id},"createdAt"=now() WHERE id=${row.id}`;
      await tx.$executeRaw`UPDATE seller_payout_accounts SET "destinationRecordId"=${row.id} WHERE "houseId"=${houseId} AND mode='sandbox' AND "platformId"=${platform} AND "accountId"=${binding.accountId}`;
      await tx.fashionHouse.update({where:{id:houseId},data:{bankName:bank.bank_name,accountNumber:bank.account_number,accountName:bank.account_name}});
    });
    return this.status(houseId);
  }
  async onboarding(input: EndpointContext) {
    const binding = await this.binding(getOwnFashionHouseId(input));
    if (!binding?.accountId) throw new ConflictException('Set up your payout recipient first.');
    const link = z.object({account:providerId,url:z.string().url()}).parse(await this.provider.request(`/v1/accounts/${binding.accountId}/account-links`,{idempotencyKey:randomUUID(),body:{type:'onboarding',return_url:'https://api.owuja.com/api/payments/bachs/payout-return',refresh_url:'https://api.owuja.com/api/payments/bachs/payout-return'}}));
    const url = new URL(link.url);
    if (link.account!==binding.accountId || url.protocol!=='https:' || !(url.hostname==='bachs.io'||url.hostname.endsWith('.bachs.io')) || url.username || url.password || url.port) throw new ConflictException('The payout onboarding link could not be validated.');
    return {url:link.url};
  }
}

@Controller('api/seller/payout-account')
@UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
@AllowedRoles('admin')
export class SellerPayoutAccountController {
  constructor(@Inject(SellerPayoutAccountService) private readonly service:SellerPayoutAccountService) {}
  @Get() @Header('Cache-Control','no-store') @RateLimit('payout-account-read',20,60000,true)
  status(@RequestInput({}) input:EndpointContext) {return this.service.status(getOwnFashionHouseId(input));}
  @Get('banks') @Header('Cache-Control','no-store') @RateLimit('payout-bank-list',10,60000,true)
  banks() {return this.service.banks();}
  @Post() @Header('Cache-Control','no-store') @RateLimit('payout-account-create',3,3600000,true)
  create(@RequestInput(createSchema) input:ValidatedInput<typeof createSchema>) {return this.service.create(input);}
  @Post('bank') @Header('Cache-Control','no-store') @RateLimit('payout-bank-save',5,3600000,true)
  bank(@RequestInput(bankSchema) input:ValidatedInput<typeof bankSchema>) {return this.service.saveBank(input);}
  @Post('onboarding') @Header('Cache-Control','no-store') @RateLimit('payout-onboarding',5,3600000,true)
  onboarding(@RequestInput({body:z.object({}).strict()}) input:EndpointContext) {return this.service.onboarding(input);}
}
