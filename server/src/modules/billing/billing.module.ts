import { Module } from "@nestjs/common";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { PaymentsController, PaymentsService } from "./payments.controller";
import { PaymentJournal } from "./payment-journal";
import { PaymentCheckoutService } from "./payment-checkout.service";
import { PaymentWebhookController } from "./payment-webhook.controller";

@Module({ controllers: [InvoicesController, PaymentsController, PaymentWebhookController], providers: [InvoicesService, PaymentsService, PaymentJournal, PaymentCheckoutService] })
export class BillingModule { }

