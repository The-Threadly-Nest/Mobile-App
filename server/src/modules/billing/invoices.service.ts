import { Inject, Injectable } from "@nestjs/common";
import { routeParam } from "../../core/http/route-param";
import type { InvoicesInput } from "./invoices.dto";
import { result, rejectRequest } from "../../core/http/endpoint-result";
import { DatabaseService } from "../../core/database/database.service";

import { getOwnFashionHouseId } from "../../core/auth/account-identity";

const invoiceInclude = {
  order: {
    include: {
      customer: true,
      fashionHouse: {
        select: {
          shopName: true,
          brandLogoUrl: true,
          location: true,
          phone: true,
        },
      },
    },
  },
} as const;

// Generate Invoice from Order

// GET Invoice Details by Order ID or Invoice ID

@Injectable()
export class InvoicesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) { }

  async post(input: InvoicesInput<"post">) {

    const fhId = getOwnFashionHouseId(input);
    const { orderId } = input.body;

    // Tenant Isolation: Verify order exists and belongs to this tenant
    const order = await this.database.client.order.findFirst({
      where: { id: orderId, fashionHouseId: fhId },
      include: { fashionHouse: true },
    });
    if (!order) {
      return rejectRequest({ error: "Order not found." }, 404);
    }
    if (["declined", "cancelled"].includes(order.status)) return rejectRequest({ error: "Invoices are not available for declined or cancelled orders." }, 409);

    const { bankName, accountNumber, accountName } = order.fashionHouse;

    // Paid invoices retain their historical snapshot. Reopening an unpaid
    // invoice refreshes payment instructions from the saved house profile.
    const existing = await this.database.client.invoice.findFirst({
      where: { orderId, order: { fashionHouseId: fhId } },
      include: invoiceInclude,
    });
    if (existing) {
      if (existing.paymentStatus === "paid" && existing.bankName && existing.accountNumber && existing.accountName) return existing;
      if (existing.bankName === bankName && existing.accountNumber === accountNumber && existing.accountName === accountName && bankName && accountNumber && accountName) {
        return existing;
      }
      if (!bankName || !accountNumber || !accountName) {
        return rejectRequest({ code: "PAYMENT_DETAILS_REQUIRED", error: "Save your bank name, account number and account name in your profile before generating an invoice." }, 409);
      }

      await this.database.client.invoice.updateMany({
        where: { id: existing.id, paymentStatus: existing.paymentStatus, order: { fashionHouseId: fhId } },
        data: {
          bankName,
          accountNumber,
          accountName,
        },
      });
      return this.database.client.invoice.findUniqueOrThrow({ where: { id: existing.id }, include: invoiceInclude });
    }



    if (!bankName || !accountNumber || !accountName) {
      return rejectRequest({ code: "PAYMENT_DETAILS_REQUIRED", error: "Save your bank name, account number and account name in your profile before generating an invoice." }, 409);
    }

    // Server-Side Recalculation: Calculate Subtotal, 7.5% VAT, and Grand Total
    const subtotal = order.price;
    const taxRate = 0.075;
    const taxAmount = Math.round(subtotal * taxRate);
    const total = subtotal + taxAmount;

    const invoice = await this.database.client.invoice.create({
      data: {
        orderId,
        subtotal,
        taxRate,
        taxAmount,
        total,
        currency: order.fashionHouse.currency,
        paymentStatus: "unpaid",
        bankName,
        accountNumber,
        accountName,
      },
      include: invoiceInclude,
    });

    return result(invoice, 201);

  }

  async getOrderByOrderId(input: InvoicesInput<"getOrderByOrderId">) {

    const fhId = getOwnFashionHouseId(input);
    const invoice = await this.database.client.invoice.findFirst({
      where: { orderId: routeParam(input, "orderId"), order: { fashionHouseId: fhId } },
      include: invoiceInclude,
    });

    if (!invoice || invoice.order.fashionHouseId !== fhId) {
      return rejectRequest({ error: "Invoice not found." }, 404);
    }
    if (["declined", "cancelled"].includes(invoice.order.status)) return rejectRequest({ error: "Invoices are not available for declined or cancelled orders." }, 409);

    return invoice;

  }

}

