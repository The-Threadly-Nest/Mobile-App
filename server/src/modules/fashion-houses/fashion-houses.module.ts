import { Module } from "@nestjs/common";
import { FashionHouseAdminController } from "./admin.controller";
import { FashionHouseAdminService } from "./admin.service";
import { FashionHousesController } from "./fashion-houses.controller";
import { FashionHousesService } from "./fashion-houses.service";
import { PaymentJournal } from "../billing/payment-journal";

@Module({ controllers: [FashionHouseAdminController, FashionHousesController], providers: [FashionHouseAdminService, FashionHousesService, PaymentJournal] })
export class FashionHousesModule { }

