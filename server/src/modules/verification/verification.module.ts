import { Module } from "@nestjs/common";
import { DojahController } from "./dojah.controller";
import { DojahService } from "./dojah.service";
@Module({ controllers: [DojahController], providers: [DojahService] })
export class VerificationModule {}
