import { Module } from "@nestjs/common";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { PaymentsController, PaymentsService } from "./payments.controller";
import { PaymentJournal } from "./payment-journal";
import { PaymentCheckoutService } from "./payment-checkout.service";
import { PaymentWebhookController } from "./payment-webhook.controller";
import { SellerPaymentsController, SellerPaymentsService } from "./seller-payments.controller";

@Module({ controllers: [InvoicesController, PaymentsController, PaymentWebhookController, SellerPaymentsController], providers: [InvoicesService, PaymentsService, PaymentJournal, PaymentCheckoutService, SellerPaymentsService] })
export class BillingModule { }

