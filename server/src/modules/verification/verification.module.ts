import { Module } from "@nestjs/common";
import { PremblyController } from "./prembly.controller";
import { PremblyService } from "./prembly.service";
@Module({ controllers: [PremblyController], providers: [PremblyService] })
export class VerificationModule {}
