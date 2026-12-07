import { Module } from "@nestjs/common";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { PaymentsController, PaymentsService } from "./payments.controller";
import { PaymentJournal } from "./payment-journal";
import { PaymentCheckoutService } from "./payment-checkout.service";
import { PaymentWebhookController } from "./payment-webhook.controller";
import { SellerPaymentsController, SellerPaymentsService } from "./seller-payments.controller";
import { PayoutReviewsController, PayoutReviewsService, SellerWithdrawalsController } from "./payout-reviews.controller";
import { PlatformOverviewController } from "./platform-overview.controller";
import { SellerPayoutAccountController, SellerPayoutAccountService } from './seller-payout-account.controller';

@Module({ controllers: [InvoicesController, PaymentsController, PaymentWebhookController, SellerPaymentsController, SellerWithdrawalsController, PayoutReviewsController, PlatformOverviewController, SellerPayoutAccountController], providers: [InvoicesService, PaymentsService, PaymentJournal, PaymentCheckoutService, SellerPaymentsService, PayoutReviewsService, SellerPayoutAccountService] })
export class BillingModule { }

