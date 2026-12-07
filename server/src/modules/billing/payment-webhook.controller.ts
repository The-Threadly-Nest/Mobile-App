import { Controller, Get, Post, HttpCode, Inject, Req, Res, BadRequestException } from "@nestjs/common";
import type { Request, Response } from "express";
import { PaymentCheckoutService } from "./payment-checkout.service";

@Controller("api/payments/bachs")
export class PaymentWebhookController {
  constructor(@Inject(PaymentCheckoutService) private readonly service: PaymentCheckoutService) {}

  @Get('payout-return')
  payoutReturn(@Res() response: Response) {
    // Navigation only; returning is never evidence of completed onboarding.
    response.setHeader('Cache-Control','no-store');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    response.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Owuja</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#fff;color:#453332;font:16px/1.5 Arial,sans-serif}main{width:calc(100% - 48px);max-width:400px;text-align:center}h1{font-size:24px;line-height:32px}p{color:#404040}a{display:block;padding:16px 24px;border-radius:36px;background:#F96951;color:white;text-decoration:none;font-weight:600;margin-top:24px}</style></head><body><main><h1>Return to Owuja</h1><p>The app will check your payout account status.</p><a href="owuja://withdrawals">Return to Owuja</a></main></body></html>`);
  }

  @Get("return")
  checkoutReturn(@Res() response: Response) {
    // Public, static landing page. Never echo checkout query parameters, accept
    // a destination URL, or change payment/order state from this redirect.
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    response.status(200).type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Owuja</title>
<style>body{margin:0;background:#fff;color:#453332;font-family:Arial,sans-serif;min-height:100vh;display:grid;place-items:center}main{max-width:360px;padding:32px}h1{font-size:24px}p{color:#404040;font-size:16px;line-height:1.6}.brand{color:#F96951;font-size:24px;font-weight:600}</style></head>
<body><main><div class="brand">Owuja</div><h1>Return to the app</h1><p>Close this browser and return to your order in Owuja. The app will check your payment status securely.</p><p>This page does not confirm that a payment was received. Please check your order before trying to pay again.</p></main></body></html>`);
  }

  @Post("webhook")
  @HttpCode(200)
  webhook(@Req() req: Request) {
    const signature = req.headers["x-bachs-signature-v2"];
    if (!Buffer.isBuffer(req.body) || typeof signature !== "string") throw new BadRequestException("A raw signed payment event is required.");
    return this.service.webhook(req.body, signature);
  }
}
