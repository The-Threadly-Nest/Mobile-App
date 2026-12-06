import { BadRequestException, Controller, Get, Header, HttpCode, Inject, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { AllowedRoles, RolesGuard, SessionGuard } from "../../core/auth/access.guards";
import { RequestInput, type EndpointContext } from "../../core/http/endpoint-input";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { DojahService, dojahStartSchema, dojahResumeSchema } from "./dojah.service";
import type { z } from "zod";
import { randomBytes } from 'node:crypto';

@Controller("api/verification/dojah")
export class DojahController {
  constructor(@Inject(DojahService) private readonly service: DojahService) {}
  @Get('browser/status')
  @Header('Cache-Control','no-store')
  async browserStatus(@Req() request: Request) {
    const {reference,expires,signature}=request.query;
    if(typeof reference!=='string'||typeof expires!=='string'||typeof signature!=='string') throw new BadRequestException('Invalid verification link.');
    return this.service.browser(reference,expires,signature,true);
  }
  @Get('browser')
  async browser(@Req() request: Request, @Res() response: Response) {
    const {reference, expires, signature} = request.query;
    if (typeof reference !== 'string' || typeof expires !== 'string' || typeof signature !== 'string') throw new BadRequestException('Invalid verification link.');
    const options = await this.service.browser(reference, expires, signature);
    const nonce = randomBytes(24).toString('base64');
    const json = JSON.stringify(options).replace(/</g, '\\u003c');
    response.setHeader('Cache-Control','no-store');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval' https://widget.dojah.io; font-src https://owuja.com; frame-src https://*.dojah.io; connect-src 'self' https://*.dojah.io; img-src https://*.dojah.io data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`);
    response.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Owuja verification</title><style>@font-face{font-family:'Instrument Sans';font-weight:400;font-display:swap;src:url('https://owuja.com/assets/fonts/InstrumentSans-Regular.ttf') format('truetype')}@font-face{font-family:'Instrument Sans';font-weight:600;font-display:swap;src:url('https://owuja.com/assets/fonts/InstrumentSans-SemiBold.ttf') format('truetype')}*{box-sizing:border-box}main[hidden]{display:none}body{margin:0;background:#fff;color:#453332;font:16px/24px 'Instrument Sans',system-ui,sans-serif}main{width:100%;max-width:480px;margin:0 auto;padding:48px 24px 24px;text-align:center;display:flex;flex-direction:column;align-items:stretch;justify-content:center;min-height:100svh;gap:16px}.verification-icon{width:88px;height:88px;border-radius:44px;background:#453332;display:flex;align-items:center;justify-content:center;align-self:center;margin-bottom:8px}button:disabled{opacity:.6}#status{margin:0 0 8px;font-size:16px;line-height:24px;color:#404040}button,a{display:flex;width:100%;min-height:56px;align-items:center;justify-content:center;padding:16px 24px;border:0;border-radius:36px;background:#F96951;color:#fff;font:600 16px/24px 'Instrument Sans',system-ui,sans-serif;text-decoration:none}a{background:#fff;color:#453332;border:1px solid #453332}button:focus-visible,a:focus-visible{outline:2px solid #453332;outline-offset:4px}#embed-container{display:none}</style></head><body><main hidden><div class="verification-icon" aria-hidden="true"><svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg></div><p id="status">Continue your identity verification.</p><button id="start">Continue verification</button> <a href="owuja://identity-verification">Return to Owuja</a></main><div id="embed-container"></div><script nonce="${nonce}">window.addEventListener('securitypolicyviolation',function(e){document.querySelector('main').hidden=false;document.getElementById('status').textContent='Verification blocked by page security policy: '+e.violatedDirective;});window.addEventListener('error',function(e){document.querySelector('main').hidden=false;if(e.target&&e.target.tagName==='SCRIPT'){document.getElementById('status').textContent='The Dojah script download failed. Error code: SDK_DOWNLOAD_FAILED.';}else if(e.filename&&e.filename.indexOf('widget.dojah.io')>=0){const m=String(e.message||'');const id=m.match(/([A-Za-z_$][A-Za-z0-9_$]{0,47}) is not defined/);document.getElementById('status').textContent='Dojah script could not execute. Error code: SDK_EXECUTION_FAILED'+(id?' ('+id[1]+' is not defined)':'');}},true);</script><script nonce="${nonce}" src="https://widget.dojah.io/widget.js"></script><script nonce="${nonce}">const options=${json};options.embed=false;const showHandoff=()=>{document.querySelector('main').hidden=false;document.body.classList.remove('verifying');};options.onSuccess=()=>{showHandoff();document.getElementById('status').textContent='Verification submitted. Return to Owuja to check the confirmed result.';window.location.href='owuja://identity-verification';};options.onError=()=>{document.getElementById('start').disabled=false;showHandoff();document.getElementById('status').textContent='Verification could not continue. Return to Owuja and try again.';};options.onClose=()=>{window.location.href='owuja://identity-verification';};document.getElementById('start').onclick=()=>{try{if(typeof window.Connect!=='function')throw new Error('SDK_NOT_LOADED');const button=document.getElementById('start');button.disabled=true;const widget=new window.Connect(options);const setup=widget.setup();widget.open();Promise.resolve(setup).catch(()=>{button.disabled=false;showHandoff();document.getElementById('status').textContent='Dojah could not initialize this session. Check the App ID, public key and allowed origin in Dojah.';});}catch(e){document.getElementById('start').disabled=false;showHandoff();document.getElementById('status').textContent='Verification could not start: '+(e && e.message==='SDK_NOT_LOADED'?'Dojah widget script did not load.':'Dojah widget initialization failed. Error type: '+(e && ['TypeError','ReferenceError','SyntaxError'].includes(e.name)?e.name:'SDK error')+'')+'';}};let returning=false;async function checkConfirmedResult(){if(returning||document.visibilityState==='hidden')return;try{const response=await fetch('/api/verification/dojah/browser/status'+window.location.search,{cache:'no-store',referrerPolicy:'no-referrer'});if(response.status===401||response.status===409){clearInterval(resultTimer);return;}if(!response.ok)return;const result=await response.json();if(result.state==='verified'){returning=true;clearInterval(resultTimer);showHandoff();document.getElementById('status').textContent='Verification confirmed. Opening Owuja…';window.location.href='owuja://identity-verification';}}catch{}}const resultTimer=setInterval(checkConfirmedResult,5000);document.getElementById('start').click();</script></body></html>`);
  }
  @Get("status")
  @Header("Cache-Control", "no-store")
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @AllowedRoles("admin")
  @RateLimit("seller-kyc-status", 30, 60000, true)
  status(@RequestInput({}) input: EndpointContext) { return this.service.status(input); }

  @Post("session")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @AllowedRoles("admin")
  @RateLimit("seller-kyc-start", 5, 3600000, true, { max: 2, windowMs: 10000 })
  start(@RequestInput({ body: dojahStartSchema }) input: EndpointContext<z.infer<typeof dojahStartSchema>>) { return this.service.start(input); }

  @Post("resume")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @AllowedRoles("admin")
  @RateLimit("seller-kyc-resume", 20, 60000, true, { max: 2, windowMs: 10000 })
  resume(@RequestInput({ body: dojahResumeSchema }) input: EndpointContext<z.infer<typeof dojahResumeSchema>>) { return this.service.start(input); }

  @Post("webhook")
  @HttpCode(200)
  webhook(@Req() request: Request) {
    const signature = request.headers["x-dojah-signature"];
    if (!Buffer.isBuffer(request.body) || typeof signature !== "string") throw new BadRequestException("A signed raw verification event is required.");
    return this.service.webhook(request.body, signature);
  }
  @Get("return")
  returnToApp(@Res() response: Response) {
    response.setHeader("Cache-Control", "no-store"); response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    response.type("html").send("<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'><title>Return to Owuja</title></head><body><main><h1>Return to Owuja</h1><p>Return to the app to check your verification result.</p><a href='owuja://identity-verification'>Open Owuja</a><p>If the app does not open, switch back to Owuja manually.</p></main></body></html>");
  }
}
