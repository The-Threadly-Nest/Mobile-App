import { BadRequestException, Controller, Get, Header, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { AllowedRoles, RolesGuard, SessionGuard } from '../../core/auth/access.guards';
import { RequestInput, type EndpointContext } from '../../core/http/endpoint-input';
import { EndpointRateGuard, RateLimit } from '../../core/http/endpoint-rate.guard';
import { PremblyService, premblyStartSchema, premblyResumeSchema } from './prembly.service';

@Controller('api/verification/prembly')
export class PremblyController {
  constructor(@Inject(PremblyService) private readonly service: PremblyService) {}
  @Get('return')
  returnToApp(@Res() response:Response) {
    const nonce=randomBytes(24).toString('base64');
    response.setHeader('Cache-Control','no-store'); response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`);
    response.type('html').send(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Owuja</title><style>body{margin:0;background:#fff;color:#000;font:16px/24px system-ui}main{min-height:100svh;display:flex;flex-direction:column;justify-content:center;gap:24px;text-align:center;max-width:440px;margin:auto;padding:24px;box-sizing:border-box}h1{font-size:20px;line-height:28px}a{background:#F96951;color:#fff;padding:16px 24px;border-radius:36px;text-decoration:none;font-weight:600}</style></head><body><main><h1>Return to Owuja</h1><p>Check your verification result in the app.</p><a href="owuja://identity-verification">Open Owuja</a></main><script nonce="${nonce}">location.replace('owuja://identity-verification');</script></body></html>`);
  }
  private link(request: Request) {
    const {reference,expires,signature}=request.query;
    if (typeof reference!=='string'||typeof expires!=='string'||typeof signature!=='string') throw new BadRequestException('Invalid verification link.');
    return this.service.browser(reference,expires,signature);
  }
  @Get('status')
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard,RolesGuard,EndpointRateGuard)
  @AllowedRoles('admin')
  @RateLimit('prembly-status',30,60000,true)
  status(@RequestInput({}) input:EndpointContext) {return this.service.status(input);}

  @Post('session')
  @HttpCode(200)
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard,RolesGuard,EndpointRateGuard)
  @AllowedRoles('admin')
  @RateLimit('prembly-start',5,3600000,true,{max:2,windowMs:10000})
  start(@RequestInput({body:premblyStartSchema}) input:EndpointContext<z.infer<typeof premblyStartSchema>>) {return this.service.start(input);}

  @Post('resume')
  @HttpCode(200)
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard,RolesGuard,EndpointRateGuard)
  @AllowedRoles('admin')
  @RateLimit('prembly-resume',10,60000,true,{max:2,windowMs:10000})
  resume(@RequestInput({body:premblyResumeSchema}) input:EndpointContext<z.infer<typeof premblyResumeSchema>>) {return this.service.start(input);}

  @Post('confirm')
  @HttpCode(200)
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard,RolesGuard,EndpointRateGuard)
  @AllowedRoles('admin')
  @RateLimit('prembly-seller-confirm',10,60000,true)
  confirmForSeller(@RequestInput({body:z.object({reference:z.string().uuid(),sessionId:z.string().regex(/^[A-Za-z0-9_-]{4,150}$/)}).strict()}) input:EndpointContext<{reference:string;sessionId:string}>) {return this.service.confirmForSeller(input);}

  @Post('webhook')
  @HttpCode(200)
  @UseGuards(EndpointRateGuard)
  @RateLimit('prembly-webhook',60,60000)
  webhook(@Req() request:Request) {
    const signature=request.headers['x-prembly-signature'];
    if (!Buffer.isBuffer(request.body)||typeof signature!=='string') throw new BadRequestException('A signed raw event is required.');
    return this.service.webhook(request.body,signature);
  }

  @Post('browser/confirm')
  @HttpCode(200)
  @Header('Cache-Control','no-store')
  @UseGuards(EndpointRateGuard)
  @RateLimit('prembly-confirm',10,60000)
  async confirm(@Req() request:Request) {
    const session=await this.link(request);
    const body=z.object({sessionId:z.string().regex(/^[A-Za-z0-9_-]{4,150}$/)}).strict().parse(request.body);
    return this.service.confirm(body.sessionId,session.reference);
  }

  @Get('browser')
  async browser(@Req() request:Request,@Res() response:Response) {
    const session=await this.link(request), options=await this.service.options(session);
    const json=JSON.stringify(options).replace(/</g,'\\u003c'), nonce=randomBytes(24).toString('base64');
    response.setHeader('Cache-Control','no-store'); response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('Permissions-Policy','camera=(self "https://prembly.com" "https://*.prembly.com"), microphone=(self "https://prembly.com" "https://*.prembly.com")');
    response.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}' https://js.prembly.com; frame-src https://prembly.com https://*.prembly.com; connect-src 'self' https://prembly.com https://*.prembly.com; img-src https://*.prembly.com data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`);
    response.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Identity verification</title><style>*{box-sizing:border-box}body{margin:0;background:#fff;color:#000;font:16px/24px system-ui,sans-serif}main{min-height:100svh;max-width:440px;margin:auto;padding:24px;display:flex;flex-direction:column;justify-content:center;text-align:center;gap:24px}button,a{min-height:56px;border-radius:36px;padding:16px 24px;font:600 16px/24px system-ui,sans-serif}button{border:0;background:#F96951;color:#fff}button:disabled{opacity:.5}a{border:1px solid #453332;color:#453332;text-decoration:none}#icon{width:88px;height:88px;border-radius:44px;background:#453332;color:white;margin:0 auto;display:grid;place-items:center}h1{font-size:20px;line-height:28px;margin:0}p{margin:0;color:#404040}</style></head><body><main><div id="icon" aria-hidden="true"><svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg></div><h1>Identity verification</h1><p id="status" role="status">Loading secure verification…</p><button id="start" disabled>Continue verification</button><a href="owuja://identity-verification">Return to Owuja</a></main><script nonce="${nonce}">const options=${json};const button=document.getElementById('start'),status=document.getElementById('status');let active=false;function loadFailed(){button.disabled=true;status.textContent='Secure verification could not load. Return to Owuja and try again.';}window.addEventListener('securitypolicyviolation',loadFailed);window.addEventListener('error',e=>{if(e.target&&e.target.tagName==='SCRIPT')loadFailed();},true);button.onclick=()=>{if(active)return;if(!window.IdentityKYC){loadFailed();return;}active=true;button.disabled=true;options.callback=async(result,data)=>{active=false;button.disabled=false;const id=data?.session_id||data?.widget_info?.session_id||data?.data?.widget_info?.session_id||result?.data?.session_id||result?.data?.widget_info?.session_id;status.textContent='Returning to Owuja to check your result…';if(id){try{await fetch('/api/verification/prembly/browser/confirm'+location.search,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:id}),cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{}}location.href='owuja://identity-verification';};try{window.IdentityKYC.verify(options);}catch{active=false;button.disabled=false;status.textContent='Verification could not start. Return to Owuja and try again.';}};const sdk=document.createElement('script');sdk.src='https://js.prembly.com/v1/inline/widget.js';sdk.nonce='${nonce}';sdk.addEventListener('load',()=>{button.disabled=false;status.textContent='Continue to your secure identity check.';button.click();});sdk.addEventListener('error',loadFailed);document.body.appendChild(sdk);</script></body></html>`);
  }
}
