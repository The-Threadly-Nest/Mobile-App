import { Controller, Get, Post, Inject, UseGuards, ForbiddenException, ConflictException, Header } from '@nestjs/common';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../../core/database/database.service';
import { SessionGuard } from '../../core/auth/access.guards';
import { RequestInput, type EndpointContext, type ValidatedInput } from '../../core/http/endpoint-input';
import { EndpointRateGuard, RateLimit } from '../../core/http/endpoint-rate.guard';
const add = { body: z.object({ email:z.string().email().transform(s=>s.toLowerCase()),name:z.string().trim().min(1).max(100),password:z.string().min(12).max(72),adminPassword:z.string().min(1).max(128) }).strict() };
const remove = { params:z.object({ id:z.string().uuid() }),body:z.object({ adminPassword:z.string().min(1).max(128),confirmation:z.literal('REMOVE') }).strict() };
@Controller('api/superadmin')
@UseGuards(SessionGuard,EndpointRateGuard)
export class SuperadminController {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private async authorize(input:Pick<EndpointContext,'authUserId'>,password?:string){
  const rows=await this.database.identityClient.$queryRaw<Array<{role:string}>>`SELECT role FROM platform_admin_memberships WHERE "userId"=${input.authUserId!} AND active=true`;
  if(rows[0]?.role!=='superadmin')throw new ForbiddenException('Superadmin access required.');
  if(password!==undefined){const user=await this.database.identityClient.user.findUnique({where:{id:input.authUserId!}});if(!user?.passwordHash||!await bcrypt.compare(password,user.passwordHash))throw new ForbiddenException('Password confirmation failed.');}
 }
 @Get('admins') @Header('Cache-Control','no-store') @RateLimit('superadmin-list',30,60000,true)
 async list(@RequestInput({}) input:EndpointContext){await this.authorize(input);return this.database.identityClient.$queryRaw`SELECT u.id,u.email,u.name,m.role,m.active FROM platform_admin_memberships m JOIN users u ON u.id=m."userId" ORDER BY m."createdAt" DESC`;}
 @Post('admins') @RateLimit('superadmin-add',5,900000,true)
 async create(@RequestInput(add) input:ValidatedInput<typeof add>){
  await this.authorize(input,input.body.adminPassword);const passwordHash=await bcrypt.hash(input.body.password,12);
  return this.database.identityClient.$transaction(async tx=>{
   if(await tx.user.findUnique({where:{email:input.body.email}}))throw new ConflictException('Account exists; existing accounts are never promoted implicitly.');
   const user=await tx.user.create({data:{email:input.body.email,name:input.body.name,passwordHash,role:'admin',active:true,emailVerifiedAt:new Date()}});
   await tx.$executeRaw`INSERT INTO platform_admin_memberships ("userId",role) VALUES (${user.id},'admin')`;
   await tx.$executeRaw`INSERT INTO platform_admin_audit (id,"actorId","targetId",action) VALUES (${randomUUID()},${input.authUserId!},${user.id},'admin_created')`;
   return {id:user.id,message:'Administrator created. Share their initial password securely; they should change it immediately.'};
  });
 }
 @Post('admins/:id/remove') @RateLimit('superadmin-remove',5,900000,true)
 async remove(@RequestInput(remove) input:ValidatedInput<typeof remove>){
  await this.authorize(input,input.body.adminPassword);
  if(input.params.id===input.authUserId)throw new ConflictException('You cannot remove yourself.');
  await this.database.identityClient.$transaction(async tx=>{
   const changed=await tx.$executeRaw`UPDATE platform_admin_memberships SET active=false WHERE "userId"=${input.params.id} AND role='admin' AND active=true`;
   if(changed!==1)throw new ConflictException('Active administrator not found. Superadmins cannot be removed here.');
   await tx.user.update({where:{id:input.params.id},data:{active:false}});
   await tx.$executeRaw`INSERT INTO platform_admin_audit (id,"actorId","targetId",action) VALUES (${randomUUID()},${input.authUserId!},${input.params.id},'admin_removed')`;
  });return {message:'Administrator access removed. Business and financial records retained.'};
 }
}
