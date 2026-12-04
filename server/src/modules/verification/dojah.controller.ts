import { BadRequestException, Controller, Get, Header, HttpCode, Inject, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { AllowedRoles, RolesGuard, SessionGuard } from "../../core/auth/access.guards";
import { RequestInput, type EndpointContext } from "../../core/http/endpoint-input";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { DojahService, dojahStartSchema, dojahResumeSchema } from "./dojah.service";
import type { z } from "zod";

@Controller("api/verification/dojah")
export class DojahController {
  constructor(@Inject(DojahService) private readonly service: DojahService) {}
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
    response.type("html").send("<!doctype html><title>Owuja verification</title><h1>Return to Owuja</h1><p>Close this page and check your identity verification status in the app.</p>");
  }
}
