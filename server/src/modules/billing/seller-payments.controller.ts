import { ConflictException, Controller, Get, Header, HttpCode, Inject, Injectable, NotFoundException, UseGuards } from "@nestjs/common";
import { AllowedRoles, RolesGuard, SessionGuard } from "../../core/auth/access.guards";
import { getOwnFashionHouseId } from "../../core/auth/account-identity";
import { DatabaseService } from "../../core/database/database.service";
import { RequestInput, type EndpointContext } from "../../core/http/endpoint-input";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { PaymentJournal } from "./payment-journal";
import { decimalMoney, moneyUnits } from "./payment-policy";
import { isReadyOrder } from "../../lib/order-fulfillment";

@Injectable()
export class SellerPaymentsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(PaymentJournal) private readonly journal: PaymentJournal) {}

  async summary(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input);
    if (process.env.BACHS_PAYMENTS_MODE !== "sandbox") return { enabled: false };
    return { enabled: true, sandbox: true, currencies: await this.journal.houseCollections(houseId), earnings: await this.journal.houseEarnings(houseId), releaseEnabled: false };
  }

  async order(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input);
    // Normal tenant data always uses the scoped client. Never fetch a financial
    // record just because someone knows its order ID.
    const order = await this.database.client.order.findFirst({ where: { id: input.params.orderId, fashionHouseId: houseId }, include: { invoice: true, fashionHouse: { select: { currency: true } } } });
    if (!order) throw new NotFoundException("Order not found.");
    if (process.env.BACHS_PAYMENTS_MODE !== "sandbox") return { enabled: false };
    const attempts = await this.journal.houseOrderAttempts(houseId, order.id);
    const currency = order.invoice?.currency || order.fashionHouse.currency;
    const received = attempts.filter(a => a.state === "collected" && a.currency === currency);
    const collectedUnits = received.reduce((sum, a) => sum + moneyUnits(a.amount), 0n);
    const total = order.invoice?.total ?? (isReadyOrder(order.items) ? order.price + Math.round(order.price * 0.075) : null);
    const totalUnits = total !== null && Number.isSafeInteger(total) && total > 0 ? moneyUnits(`${total}.00`) : null;
    const needsReview = attempts.some(a => ["submitting", "review"].includes(a.state) || a.currency !== currency) || (totalUnits !== null && collectedUnits > totalUnits) || (["declined", "cancelled"].includes(order.status) && collectedUnits > 0n);
    const paid = !needsReview && totalUnits !== null && collectedUnits === totalUnits;
    const depositPaid = received.some(a => a.phase === "deposit");
    return {
      enabled: true, sandbox: true, orderId: order.id, currency,
      collected: decimalMoney(collectedUnits),
      balance: totalUnits === null ? null : decimalMoney(totalUnits > collectedUnits ? totalUnits - collectedUnits : 0n),
      paid, depositPaid, needsReview, releaseEnabled: false,
      label: needsReview ? "Payment needs review" : paid ? "Full payment received" : depositPaid ? "Deposit received" : collectedUnits > 0n ? "Partial payment received" : "Awaiting payment",
      // Return no request bodies, fingerprints, keys or provider credentials.
      payments: attempts.map(a => ({ phase: a.phase, amount: a.amount, currency: a.currency, state: a.state, updatedAt: a.updatedAt })),
    };
  }

  async receipt(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input);
    const payment = await this.order(input);
    if (!("paid" in payment) || !payment.paid) throw new ConflictException("A receipt is available only after full payment is verified.");
    const order = await this.database.client.order.findFirst({ where: { id: input.params.orderId, fashionHouseId: houseId }, include: {
      invoice: true, customer: { select: { name: true } }, fashionHouse: { select: { shopName: true, brandLogoUrl: true, location: true } },
    } });
    if (!order || !isReadyOrder(order.items)) throw new NotFoundException("Ready-to-wear purchase not found.");
    const attempts = await this.journal.houseOrderAttempts(houseId, order.id);
    const received = attempts.filter(attempt => attempt.state === "collected");
    const subtotal = order.invoice?.subtotal ?? order.price;
    const taxAmount = order.invoice?.taxAmount ?? Math.round(subtotal * 0.075);
    return {
      orderId: order.id, customerName: order.customer.name, shopName: order.fashionHouse.shopName,
      shopLogo: order.fashionHouse.brandLogoUrl, location: order.fashionHouse.location,
      itemName: order.itemName, subtotal, taxAmount, total: order.invoice?.total ?? subtotal + taxAmount,
      currency: payment.currency, paidAt: received.reduce((latest, attempt) => attempt.updatedAt > latest ? attempt.updatedAt : latest, received[0]?.updatedAt ?? order.createdAt),
      status: "paid", sandbox: true,
    };
  }
}

@Controller("api/payments/seller")
@UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
@AllowedRoles("admin")
export class SellerPaymentsController {
  constructor(@Inject(SellerPaymentsService) private readonly service: SellerPaymentsService) {}

  @Get("summary")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("seller-payment-summary", 60, 60000, true)
  summary(@RequestInput({}) input: EndpointContext) { return this.service.summary(input); }

  @Get("orders/:orderId")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("seller-order-payments", 60, 60000, true)
  order(@RequestInput({}) input: EndpointContext) { return this.service.order(input); }

  @Get("orders/:orderId/receipt")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("seller-payment-receipt", 30, 60000, true)
  receipt(@RequestInput({}) input: EndpointContext) { return this.service.receipt(input); }
}
