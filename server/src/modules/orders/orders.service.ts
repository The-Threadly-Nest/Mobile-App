import { Inject, Injectable } from "@nestjs/common";
import { saveDecline } from "../../lib/decline-record";
import { routeParam } from "../../core/http/route-param";
import type { OrdersInput } from "./orders.dto";
import { result, rejectRequest } from "../../core/http/endpoint-result";
import { DatabaseService } from "../../core/database/database.service";
import { orderAccessWhere, bookingAccessWhere, availableSlotClaimWhere } from "../../lib/authorization";
import { catalogOrderSignature, prepareCatalogOrder } from "../../lib/catalog-commerce";
import { isReadyOrder, readyOrderProgress, readyOrderLabel } from "../../lib/order-fulfillment";
import { buildOrderReference } from "../../lib/order-reference";
import { AppError, ConflictError, NotFoundError, BadRequestError } from "../../utils/errors";
import { moneyUnits } from "../billing/payment-policy";

import { getOwnFashionHouseId } from "../../core/auth/account-identity";

import { formatEstimatedReady } from "../../utils/dateUtils";
import { sendNotificationToAdmin, sendNotificationToUser } from "../../lib/notifications";
import { isUniqueConstraintError, readIdempotencyKey } from "../../lib/idempotency";
import { type CollectionPagination } from "../../schemas/pagination.schema";
import { collectionWindow, collectionPage } from "../../lib/pagination";

const STATUS_LABELS: Record<string, { title: string; body: string }> = {
  declined: { title: "Order declined", body: "Your order request was declined." },
  pending_admin_review: { title: "Order Received ✅", body: "Your order is under review by the fashion house." },
  measurements_confirmed: { title: "Measurements Confirmed 📏", body: "Your measurements have been confirmed. Production begins soon!" },
  fabric_sourced: { title: "Fabric Sourced 🧵", body: "The perfect fabric for your garment has been sourced." },
  in_production: { title: "In Production ✂️", body: "Your garment is now being crafted by our tailors." },
  quality_check: { title: "Quality Check 🔍", body: "Final quality checks are underway on your order." },
  ready_for_pickup: { title: "Ready for Pickup 🎉", body: "Your garment is ready! Come pick it up at your convenience." },
  ready: { title: "Ready for Pickup 🎉", body: "Your garment is ready! Come pick it up at your convenience." },
  completed: { title: "Order Completed 🌟", body: "Thank you! Your order has been marked as completed." },
  delivered: { title: "Order Delivered 📦", body: "Your garment has been delivered. Enjoy wearing it!" },
  cancelled: { title: "Order Cancelled", body: "Your order has been cancelled. Contact us if you have questions." },
};

function getProgressPercent(status: string): number {
  switch (status) {
    case "booked":
    case "order_placed":
    case "pending_admin_review":
      return 16;
    case "measurements_confirmed":
      return 35;
    case "fabric_sourced":
      return 50;
    case "in_production":
      return 70;
    case "quality_check":
      return 85;
    case "ready_for_pickup":
    case "ready":
    case "completed":
    case "delivered":
      return 100;
    default:
      return 25;
  }
}

function generateOrderNumberServer(idOrBookingId?: string): string {
  if (!idOrBookingId) return "#OWU-2000";
  if (/^#(?:TFH|OWU)-/.test(idOrBookingId)) return idOrBookingId.replace(/^#TFH-/, "#OWU-");
  const cleanId = idOrBookingId.replace(/^esc-/, "");
  let hash = 0;
  for (let i = 0;i < cleanId.length;i++) {
    hash = (hash << 5) - hash + cleanId.charCodeAt(i);
    hash |= 0;
  }
  const num = 2000 + (Math.abs(hash) % 900);
  return `#OWU-${num}`;
}

function resolveGarmentImageUrl(garmentTitle?: string, fashionHouse?: any): string {
  const lowerTitle = (garmentTitle || "").toLowerCase();
  if (!lowerTitle) return "";
  if (fashionHouse?.catalogItems && fashionHouse.catalogItems.length > 0) {
    const match = fashionHouse.catalogItems.find(
      (item: any) => lowerTitle.includes(item.name.toLowerCase()) || item.name.toLowerCase().includes(lowerTitle)
    );
    if (match?.imageUrl) return match.imageUrl;
  }

  return "";
}

function snapshotImage(snapshot: unknown): string {
  if (Array.isArray(snapshot)) return snapshotImage(snapshot[0]);
  return snapshot && typeof snapshot === "object" && "imageUrl" in snapshot && typeof snapshot.imageUrl === "string" ? snapshot.imageUrl : "";
}

// GET /api/orders/my-orders — Customer list own bookings & orders

// POST /api/orders/catalog-checkout — customer purchases catalog items directly.

// Legacy clients created free-form bookings here without reserving a
// tenant-owned slot. Booking now requires selecting a fashion-house slot.

// GET /api/orders/track/:id — Customer or Staff fetch booking/order tracking details

// POST /api/orders/track/:id/cancel — Customer or Admin/Staff cancel booking/order

// Create Order (Admin / Staff)

// List Orders

// Get Single Order Details (Admin & Staff)

// Admin Assign Staff Member to Order

// Update Status

@Injectable()
export class OrdersService {
  async discount(input: OrdersInput<'discount'>) {
    const houseId=getOwnFashionHouseId(input), orderId=routeParam(input,'id');
    return this.database.identityClient.$transaction(async tx=>{
      const rows=await tx.$queryRaw<Array<{id:string;price:number;status:string}>>`SELECT id,price,status FROM orders WHERE id=${orderId} AND "fashionHouseId"=${houseId} FOR UPDATE`;
      const order=rows[0];
      if(!order) return rejectRequest({error:'Order not found.'},404);
      const details = await tx.order.findUnique({where:{id:orderId},select:{items:true}});
      if(isReadyOrder(details?.items)) return rejectRequest({error:'Negotiated discounts are only available for custom-fit orders.'},400);
      if(['completed','delivered','cancelled','declined'].includes(order.status)) return rejectRequest({error:'This order can no longer be discounted.'},409);
      const attempts=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM payment_attempts WHERE "orderId"=${orderId} LIMIT 1`;
      const invoice=await tx.invoice.findUnique({where:{orderId}});
      if(attempts.length || (invoice && invoice.paymentStatus !== 'unpaid')) return rejectRequest({error:'A checkout or payment already exists. Its agreed price cannot be changed.'},409);
      const prior=await tx.$queryRaw<Array<{amount:number}>>`SELECT amount FROM order_discounts WHERE "orderId"=${orderId}`;
      if(prior.length) return rejectRequest({error:'A negotiated discount is already saved for this order.'},409);
      if(input.body.amount>=order.price) return rejectRequest({error:'Discount must be less than the order subtotal.'},400);
      const price=order.price-input.body.amount, taxAmount=Math.round(price*0.075);
      await tx.$executeRaw`INSERT INTO order_discounts ("orderId","originalPrice",amount,reason,"appliedBy") VALUES (${orderId},${order.price},${input.body.amount},${input.body.reason},${input.authUserId!})`;
      await tx.order.update({where:{id:orderId},data:{price}});
      if(invoice) await tx.invoice.update({where:{orderId},data:{subtotal:price,taxRate:0.075,taxAmount,total:price+taxAmount}});
      return {originalPrice:order.price,discount:input.body.amount,subtotal:price,taxAmount,total:price+taxAmount};
    });
  }
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) { }

  async postExistingMeasurements(input: OrdersInput<"postExistingMeasurements">) {
    const userId = input.authUserId!;
    const requestKey = readIdempotencyKey(input.headers);
    if (!requestKey) throw new BadRequestError("Please confirm your order again.");
    const idempotencyKey = `measurements:${userId}:${requestKey}`;
    const item = await this.database.client.catalogItem.findUnique({ where: { id: input.body.catalogItemId } });
    if (!item || item.fulfillmentType !== "custom_fit") throw new BadRequestError("Choose an available custom-fit item.");
    const findPrior = () => this.database.client.order.findFirst({ where: { fashionHouseId: item.fashionHouseId, idempotencyKey, customer: { userId } } });
    const prior = await findPrior();
    if (prior) {
      if (!Array.isArray(prior.items) || !prior.items.some(line => line && typeof line === "object" && !Array.isArray(line) && line.catalogItemId === item.id)) throw new ConflictError("This order request was already used for a different item. Please reopen the item.");
      return result(prior, 200);
    }
    let order;
    try {
      order = await this.database.client.$transaction(async tx => {
        const customer = await tx.customer.findFirst({
          where: { userId, fashionHouseId: item.fashionHouseId, status: "active", measurements: { some: {} } },
          orderBy: { updatedAt: "desc" }, include: { measurements: { orderBy: [{ recordedAt: "desc" }, { id: "desc" }] } },
        });
        if (!customer) throw new BadRequestError("This fashion house has no saved measurements linked to your account. Book a measurement appointment or ask the admin to link your record.");
        const seen = new Set<string>();
        const measurements = customer.measurements.filter(row => { if (seen.has(row.field)) return false; seen.add(row.field); return true; }).map(row => ({ field: row.field, value: row.value, unit: row.unit, recordedAt: row.recordedAt.toISOString() }));
        const created = await tx.order.create({ data: {
          fashionHouseId: item.fashionHouseId, customerId: customer.id, itemName: item.name,
          price: item.priceFrom ?? 0, status: "order_placed", idempotencyKey,
          items: [{ catalogItemId: item.id, name: item.name, imageUrl: item.imageUrl, quantity: 1, unitPrice: item.priceFrom ?? 0, fulfillmentType: "custom_fit", measurementSource: "saved", measurements }],
        } });
        await tx.directMessage.create({ data: {
          fashionHouseId: item.fashionHouseId, customerId: userId, senderId: userId, senderRole: "customer",
          text: `I placed order ${generateOrderNumberServer(created.id)} for ${item.name} using my saved measurements with your fashion house. Please confirm the fit, details and final price with me here.`,
        } });
        return created;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) { const existing = await findPrior(); if (existing) return result(existing, 200); }
      throw error;
    }
    void sendNotificationToAdmin(item.fashionHouseId, "New custom-fit order", `A returning customer ordered ${item.name} using saved measurements. Open their chat to clarify the details.`, { screen: "orders", orderId: order.id, senderId: userId });
    return result(order, 201);
  }

  async postMeasurementBooking(input: OrdersInput<"postMeasurementBooking">) {
    const customerId = input.authUserId!;
    const idempotencyKey = readIdempotencyKey(input.headers);
    if (!idempotencyKey) throw new BadRequestError("Please select your measurement appointment again.");
    const { catalogItemId, availableSlotId, notes } = input.body;
    const findPrior = () => this.database.client.booking.findFirst({ where: { customerId, idempotencyKey }, include: { availableSlot: true, fashionHouse: { select: { shopName: true, timezone: true } } } });
    const prior = await findPrior();
    if (prior) {
      if (prior.catalogItemId !== catalogItemId || prior.availableSlotId !== availableSlotId) throw new ConflictError("That request was already used. Please choose your appointment again.");
      return result(prior, 200);
    }
    let booking;
    try {
      booking = await this.database.client.$transaction(async tx => {
        const item = await tx.catalogItem.findUnique({ where: { id: catalogItemId } });
        if (!item) throw new NotFoundError("This item is no longer available.");
        if (item.fulfillmentType !== "custom_fit") throw new BadRequestError("This item is ready for pickup. Choose your size and add it to your cart.");
        const claim = { ...availableSlotClaimWhere(availableSlotId, item.fashionHouseId), booking: { is: null } };
        const claimed = await tx.availableSlot.updateMany({ where: claim, data: { booked: true } });
        if (claimed.count !== 1) throw new ConflictError("That appointment is no longer available. Please choose another time.");
        const slot = await tx.availableSlot.findUniqueOrThrow({ where: { id: availableSlotId } });
        if (!slot.startsAt) throw new ConflictError("Please choose another appointment time.");
        return tx.booking.create({ data: {
          customerId, fashionHouseId: item.fashionHouseId, availableSlotId, catalogItemId, purpose: "measurement",
          catalogSnapshot: { id: item.id, name: item.name, imageUrl: item.imageUrl, priceFrom: item.priceFrom },
          styleNotes: "Measurement for " + item.name + (notes ? ": " + notes : ""),
          preferredDate: slot.startsAt, preferredTime: slot.time, isFirstTime: true,
          status: "pending_admin_review", idempotencyKey,
        }, include: { availableSlot: true, fashionHouse: { select: { shopName: true, timezone: true } } } });
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await findPrior();
        if (existing && existing.catalogItemId === catalogItemId && existing.availableSlotId === availableSlotId) return result(existing, 200);
      }
      throw error;
    }
    const bookingCustomer = await this.database.client.user.findUnique({ where: { id: customerId }, select: { name: true } }).catch(() => null);
    void sendNotificationToAdmin(booking.fashionHouseId, "New measurement request", `${bookingCustomer?.name || "A customer"} booked a measurement appointment.`, { screen: "orders", bookingId: booking.id, senderId: customerId });
    return result(booking, 201);
  }

  async getMyOrders(input: OrdersInput<"getMyOrders">) {

    const userId = input.authUserId!;
    const { page, limit } = input.query as unknown as CollectionPagination;
    const windowEnd = page * limit + 1;
    const [bookings, standaloneOrders] = await Promise.all([
      this.database.client.booking.findMany({
        where: { customerId: userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: windowEnd,
        include: {
          fashionHouse: {
            select: {
              id: true,
              shopName: true,
              catalogItems: {
                select: { id: true, name: true, imageUrl: true },
                orderBy: { createdAt: "desc" },
                take: 25,
              },
            },
          },
          order: { select: { id: true, status: true } },
        },
      }),
      this.database.client.order.findMany({
        where: { bookingId: null, customer: { userId } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: windowEnd,
        include: {
          fashionHouse: {
            select: {
              id: true,
              shopName: true,
              catalogItems: {
                select: { id: true, name: true, imageUrl: true },
                orderBy: { createdAt: "desc" },
                take: 25,
              },
            },
          },
        },
      }),
    ]);

    const formatted = bookings.map((b) => {
      const canonicalId = b.order?.id || b.id;
      const currentStatus = b.order?.status || b.status;

      let mappedStatus: "active" | "completed" | "declined" = "active";
      if (currentStatus === "completed" || currentStatus === "delivered") {
        mappedStatus = "completed";
      } else if (currentStatus === "declined" || currentStatus === "cancelled") {
        mappedStatus = "declined";
      }

      // Dynamically resolve real garment photo from fashion house catalog or garment type
      let realImage = snapshotImage(b.catalogSnapshot);
      const lowerNotes = (b.styleNotes || "").toLowerCase();
      if (!realImage && lowerNotes && b.fashionHouse?.catalogItems && b.fashionHouse.catalogItems.length > 0) {
        const match = b.fashionHouse.catalogItems.find(
          (item) => lowerNotes.includes(item.name.toLowerCase()) || item.name.toLowerCase().includes(lowerNotes)
        );
        if (match?.imageUrl) {
          realImage = match.imageUrl;
        }
      }

      return {
        _createdAt: b.createdAt,
        id: b.id,
        orderId: b.order?.id,
        bookingId: b.id,
        purpose: b.purpose,
        fulfillmentType: "custom_fit",
        catalogItemId: b.catalogItemId,
        atelierName: b.fashionHouse?.shopName || "Fashion House",
        garmentType: b.styleNotes || "Bespoke Fitting",
        orderNumber: generateOrderNumberServer(canonicalId),
        estimatedReady: (b.purpose === "measurement" ? "Measurement: " : "") + formatEstimatedReady(b.preferredTime, b.preferredDate),
        progressPercent: getProgressPercent(currentStatus),
        imageUrl: realImage,
        status: mappedStatus,
        rawStatus: currentStatus,
      };
    });

    const standaloneFormatted = standaloneOrders.map((order) => {
      const readyToWear = isReadyOrder(order.items);
      let mappedStatus: "active" | "completed" | "declined" = "active";
      if (["completed", "delivered"].includes(order.status)) mappedStatus = "completed";
      if (["declined", "cancelled"].includes(order.status)) mappedStatus = "declined";
      return {
        _createdAt: order.createdAt,
        id: order.id,
        orderId: order.id,
        atelierName: order.fashionHouse.shopName || "Fashion House",
        garmentType: order.itemName,
        orderNumber: generateOrderNumberServer(order.id),
        fulfillmentType: readyToWear ? "ready_to_wear" : "custom_fit",
        estimatedReady: readyToWear ? readyOrderLabel(order.status) : "Awaiting fashion house confirmation",
        progressPercent: readyToWear ? readyOrderProgress(order.status) : getProgressPercent(order.status),
        imageUrl: snapshotImage(order.items) || resolveGarmentImageUrl(order.itemName, order.fashionHouse),
        items: order.items,
        status: mappedStatus,
        rawStatus: order.status,
      };
    });

    const offset = (page - 1) * limit;
    const combinedWindow = [...formatted, ...standaloneFormatted]
      .sort((a, b) => b._createdAt.getTime() - a._createdAt.getTime())
      .slice(offset, offset + limit + 1)
      .map(({ _createdAt, ...order }) => order);

    return collectionPage(combinedWindow, page, limit);

  }

  async postCatalogCheckout(input: OrdersInput<"postCatalogCheckout">) {
    const userId = input.authUserId!;
    const idempotencyKey = readIdempotencyKey(input.headers);
    if (!idempotencyKey) throw new BadRequestError("We couldn't confirm this order request. Please refresh your cart and try again.");
    const { fashionHouseId, items } = input.body;
    const selection = catalogOrderSignature(items);
    if (!selection) throw new BadRequestError("Choose valid item quantities (up to 20 of each size and colour).");
    const validateReplay = <T extends { items: unknown }>(order: T): T => {
      if (catalogOrderSignature(order.items) !== selection) throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This checkout reference belongs to a different selection. Please reopen your cart.");
      return order;
    };
    const findPrior = () => this.database.client.order.findFirst({
      where: { fashionHouseId, idempotencyKey, customer: { userId } },
      include: { fashionHouse: { select: { shopName: true } } },
    });
    const priorOrder = await findPrior();
    if (priorOrder) return result(validateReplay(priorOrder), 200);
    let order;
    let created = false;
    try {
      order = await this.database.client.$transaction(async tx => {
        // Serialize all purchase decisions for this customer across replicas.
        // Cast void to text so Prisma can read the advisory-lock result.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`catalog:${userId}`}, 0))::text AS locked`;
        const replay = await tx.order.findFirst({ where: { fashionHouseId, idempotencyKey, customer: { userId } }, include: { fashionHouse: { select: { shopName: true } } } });
        if (replay) return validateReplay(replay);
        const [catalogItems, user, house] = await Promise.all([
          tx.catalogItem.findMany({ where: { id: { in: [...new Set(items.map(item => item.catalogItemId))] }, fashionHouseId } }),
          tx.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
          tx.fashionHouse.findUnique({ where: { id: fashionHouseId }, select: { id: true } }),
        ]);
        if (!house) throw new NotFoundError("Fashion house not found.");
        const prepared = prepareCatalogOrder(catalogItems, items);
        const recent = await tx.order.findMany({
          where: { fashionHouseId, customer: { userId }, createdAt: { gte: new Date(Date.now() - 10 * 60000) }, status: { notIn: ["cancelled", "declined"] } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
          include: { invoice: true, fashionHouse: { select: { currency: true } } },
        });
        const duplicate = recent.find(candidate => catalogOrderSignature(candidate.items) === selection);
        if (duplicate) {
          let paid = duplicate.invoice?.paymentStatus === "paid";
          if (!paid && process.env.BACHS_PAYMENTS_MODE === "sandbox") {
            // Internal financial check, bound to BOTH the scoped order and its
            // verified customer. Never trust a client-side paid flag.
            const payments = await this.database.identityClient.$queryRaw<Array<{ amount: string; currency: string; state: string }>>`SELECT p.amount::text AS amount,p.currency,p.state FROM payment_attempts p JOIN orders o ON o.id=p."orderId" JOIN customers c ON c.id=o."customerId" WHERE o.id=${duplicate.id} AND c."userId"=${userId}`;
            const currency = duplicate.invoice?.currency || duplicate.fashionHouse.currency;
            const total = duplicate.invoice?.total ?? duplicate.price + Math.round(duplicate.price * 0.075);
            paid = payments.length > 0 && payments.every(p => p.currency === currency && p.state === "collected") && payments.reduce((sum, p) => sum + moneyUnits(p.amount), 0n) === moneyUnits(`${total}.00`);
          }
          if (!paid || input.body.repeatOfOrderId !== duplicate.id) throw new AppError(409, "RECENT_ORDER", "You just ordered this item. Open your existing order before placing another.", { orderId: duplicate.id, canRepeat: paid });
          // The confirmation is bound to the latest matching PAID order. A
          // second concurrent confirmation sees the newly created unpaid order
          // and cannot create a third one using the same confirmation.
        }
        let customer = await tx.customer.findFirst({ where: { fashionHouseId, userId } });
        if (!customer) customer = await tx.customer.create({ data: { fashionHouseId, userId, name: user?.name || user?.email || "Customer", status: "active" } });
        const newOrder = await tx.order.create({
          data: { fashionHouseId, customerId: customer.id, itemName: prepared.itemName, items: prepared.items, price: prepared.total, status: "order_placed", idempotencyKey },
          include: { fashionHouse: { select: { shopName: true } } },
        });
        created = true;
        return newOrder;
      });
    } catch (error) {
      // PostgreSQL aborts a failed transaction: query idempotent retries outside it.
      if (isUniqueConstraintError(error)) {
        const existing = await findPrior();
        if (existing) return result(validateReplay(existing), 200);
      }
      throw error;
    }
    const orderCustomer = await this.database.client.user.findUnique({ where: { id: userId }, select: { name: true } }).catch(() => null);
    if (created) void sendNotificationToAdmin(fashionHouseId, "New order", `You have an order from ${orderCustomer?.name || "a customer"}.`, { screen: "orders", orderId: order.id, senderId: userId });
    return result(order, created ? 201 : 200);
  }

  async postMyOrders(input: OrdersInput<"postMyOrders">) {
    return rejectRequest({
      code: "BOOKING_FLOW_UPDATED",
      error: "Please update the app and select an available fitting slot from the fashion house.",
    }, 410);
  }

  async getTrackById(input: OrdersInput<"getTrackById">) {

    const id = routeParam(input, "id");
    const userId = input.authUserId!;
    const isStaffOrAdmin = input.authRole === "admin" || input.authRole === "staff";

    // Fire both lookups in parallel — whichever resolves with a record wins
    const [booking, order] = await Promise.all([
      this.database.client.booking.findFirst({
        where: {
          id,
          ...bookingAccessWhere(input),
        },
        include: {
          fashionHouse: {
            select: {
              id: true,
              shopName: true,
              location: true,
              phone: true,
              brandLogoUrl: true,
              catalogItems: { select: { id: true, name: true, imageUrl: true } },
            },
          },
          order: {
            include: {
              staff: { select: { id: true, name: true, email: true } },
            },
          },
        },
      }),
      this.database.client.order.findFirst({
        where: { id, ...orderAccessWhere(input) },
        include: {
          fashionHouse: {
            select: {
              id: true,
              shopName: true,
              location: true,
              phone: true,
              brandLogoUrl: true,
              catalogItems: { select: { id: true, name: true, imageUrl: true } },
            },
          },
          customer: { select: { id: true, name: true, phone: true, userId: true } },
          staff: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    if (booking) {
      const currentStatus = (booking as any).order?.status || booking.status;
      const declineReason = currentStatus === "declined" ? await this.customerDeclineReason(booking.fashionHouseId, [booking.id, booking.order?.id].filter((id): id is string => Boolean(id))) : null;
      const snapshot = booking.catalogSnapshot as any;
      const rawGarment = (booking as any).order?.itemName || snapshot?.name || booking.styleNotes || "Bespoke Garment";
      const garmentType = rawGarment.replace(/^Measurement for\s*:?\s*/i, "").trim() || "Bespoke Garment";
      const imageUrl = snapshotImage(booking.catalogSnapshot) || resolveGarmentImageUrl(garmentType, booking.fashionHouse);

      return {
        id: booking.id,
        orderId: (booking as any).order?.id,
        fulfillmentType: "custom_fit",
        atelierName: booking.fashionHouse?.shopName || "Luxury Fashion House",
        fashionHouseId: booking.fashionHouseId,
        fashionHousePhone: booking.fashionHouse?.phone,
        fashionHouseLocation: booking.fashionHouse?.location,
        garmentType,
        status: currentStatus,
        declineReason,
        progressPercent: getProgressPercent(currentStatus),
        preferredDate: booking.preferredDate,
        preferredTime: booking.preferredTime,
        estimatedReady: formatEstimatedReady(booking.preferredTime, booking.preferredDate),
        price: (booking as any).order?.price,
        imageUrl,
        staff: (booking as any).order?.staff
          ? {
            name: (booking as any).order.staff.name,
            email: (booking as any).order.staff.email,
          }
          : null,
      };
    }

    if (order) {
      if (!isStaffOrAdmin && order.customer.userId !== userId) {
        return rejectRequest({ error: "You don't have permission to view this." }, 403);
      }

      const garmentType = order.itemName || "Bespoke Garment";
      const imageUrl = snapshotImage(order.items) || resolveGarmentImageUrl(garmentType, order.fashionHouse);
      const readyToWear = isReadyOrder(order.items);

      return {
        id: order.id,
        declineReason: order.status === "declined" ? await this.customerDeclineReason(order.fashionHouseId, [order.id, order.bookingId].filter((id): id is string => Boolean(id))) : null,
        orderId: order.id,
        fulfillmentType: readyToWear ? "ready_to_wear" : "custom_fit",
        cancellationRequestedAt: order.cancellationRequestedAt,
        customerCollectedAt: order.customerCollectedAt,
        items: order.items,
        updatedAt: order.updatedAt,
        atelierName: order.fashionHouse?.shopName || "Luxury Fashion House",
        fashionHouseId: order.fashionHouseId,
        fashionHousePhone: order.fashionHouse?.phone,
        fashionHouseLocation: order.fashionHouse?.location,
        garmentType,
        status: order.status,
        progressPercent: readyToWear ? readyOrderProgress(order.status) : getProgressPercent(order.status),
        estimatedReady: readyToWear ? readyOrderLabel(order.status) : order.status === "order_placed" ? "Awaiting fashion house confirmation" : order.status.replace(/_/g, " "),
        price: order.price,
        imageUrl,
        customer: {
          name: order.customer.name,
          phone: order.customer.phone,
        },
        staff: order.staff
          ? {
            name: order.staff.name,
            email: order.staff.email,
          }
          : null,
      };
    }

    return rejectRequest({ error: "Booking or order not found." }, 404);

  }

  async postTrackByIdCancel(input: OrdersInput<"postTrackByIdCancel">) {

    const id = routeParam(input, "id");
    const userId = input.authUserId!;
    const isStaffOrAdmin = input.authRole === "admin" || input.authRole === "staff";

    const [booking, order] = await Promise.all([
      this.database.client.booking.findFirst({
        where: {
          id,
          ...bookingAccessWhere(input),
        },
        include: { order: { select: { id: true } } },
      }),
      this.database.client.order.findFirst({
        where: { id, ...orderAccessWhere(input) },
        include: {
          customer: { select: { userId: true } },
          booking: { select: { id: true, availableSlotId: true } },
        },
      }),
    ]);

    if (!booking && !order) {
      return rejectRequest({ error: "Booking or order not found." }, 404);
    }

    if (order && !isStaffOrAdmin && order.customer.userId !== userId) {
      return rejectRequest({ error: "You don't have permission to view this." }, 403);
    }

    // Older app builds must not instantly cancel a paid ready-to-wear order.
    if (!isStaffOrAdmin && order && isReadyOrder(order.items)) return this.postRequestCancellation(input);

    const currentStatus = order?.status || booking?.status || "booked";
    const nonCancellable = ["fabric_sourced", "in_production", "quality_check", "ready_for_pickup", "ready", "completed", "delivered"];
    if (nonCancellable.includes(currentStatus)) {
      return rejectRequest({
        error: isReadyOrder(order?.items) ? "This order is already being prepared or collected. Please contact the fashion house if you need help." : "This order is already being made. Please contact the fashion house if you need to cancel.",
      }, 400);
    }

    await this.database.client.$transaction(async (tx) => {
      const bookingToCancel = booking ?? order?.booking;
      if (bookingToCancel) {
        await tx.booking.update({
          where: { id: bookingToCancel.id },
          data: { status: "cancelled", availableSlotId: null },
        });
        if (bookingToCancel.availableSlotId) {
          await tx.availableSlot.updateMany({
            where: {
              id: bookingToCancel.availableSlotId,
              fashionHouseId: booking?.fashionHouseId ?? order?.fashionHouseId,
              booked: true,
            },
            data: { booked: false },
          });
        }
      }
      if (order) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "cancelled" },
        });
      } else if (booking?.order) {
        await tx.order.update({
          where: { id: booking.order.id },
          data: { status: "cancelled" },
        });
      }
    });

    return { success: true, message: "Order cancelled successfully.", status: "cancelled" };

  }

  async postRequestCancellation(input: OrdersInput<"postRequestCancellation">) {
    const order = await this.database.client.order.findFirst({ where: { id: routeParam(input, "id"), customer: { userId: input.authUserId }, }, include: { customer: { select: { name: true } } } });
    if (!input.authUserId || input.authRole !== "customer" || !order) throw new NotFoundError("Order not found.");
    if (!isReadyOrder(order.items)) throw new BadRequestError("This request is for ready-to-wear orders only.");
    if (order.cancellationRequestedAt) return { requested: true, cancellationRequestedAt: order.cancellationRequestedAt };
    if (["cancelled", "declined", "completed", "delivered"].includes(order.status) || order.customerCollectedAt) throw new ConflictError("This order cannot be requested for cancellation.");
    const requestedAt = new Date();
    const changed = await this.database.client.order.updateMany({ where: { id: order.id, customer: { userId: input.authUserId }, status: order.status, cancellationRequestedAt: null, customerCollectedAt: null }, data: { cancellationRequestedAt: requestedAt } });
    if (changed.count) void sendNotificationToAdmin(order.fashionHouseId, "Cancellation requested", `${order.customer.name || "A customer"} requested cancellation. Review the order and any payment before cancelling or refunding.`, { screen: "orders", orderId: order.id, senderId: input.authUserId });
    if (!changed.count) {
      const latest = await this.database.client.order.findFirst({ where: { id: order.id, customer: { userId: input.authUserId } } });
      if (!latest?.cancellationRequestedAt) throw new ConflictError("The order changed. Refresh before trying again.");
      return { requested: true, cancellationRequestedAt: latest.cancellationRequestedAt };
    }
    // No order-status transition, refund, or transfer is performed here.
    return { requested: true, cancellationRequestedAt: requestedAt };
  }

  async postConfirmCollection(input: OrdersInput<"postConfirmCollection">) {
    if (!input.authUserId || input.authRole !== "customer") throw new NotFoundError("Order not found.");
    const order = await this.database.client.order.findFirst({ where: { id: routeParam(input, "id"), customer: { userId: input.authUserId } }, include: { invoice: true, fashionHouse: { select: { currency: true } }, customer: { select: { name: true } } } });
    if (!order) throw new NotFoundError("Order not found.");
    if (!isReadyOrder(order.items)) throw new BadRequestError("Collection confirmation is available for ready-to-wear orders only.");
    if (order.customerCollectedAt) return { status: "completed", customerCollectedAt: order.customerCollectedAt };
    if (!["ready", "ready_for_pickup", "completed", "delivered"].includes(order.status) || order.cancellationRequestedAt) throw new ConflictError("This order isn't available for collection confirmation. Contact the fashion house if a cancellation is pending.");
    let paid = order.invoice?.paymentStatus === "paid";
    if (!paid && process.env.BACHS_PAYMENTS_MODE === "sandbox") {
      const payments = await this.database.identityClient.$queryRaw<Array<{ amount: string; currency: string; state: string }>>`SELECT p.amount::text AS amount,p.currency,p.state FROM payment_attempts p JOIN orders o ON o.id=p."orderId" JOIN customers c ON c.id=o."customerId" WHERE o.id=${order.id} AND c."userId"=${input.authUserId}`;
      const currency = order.invoice?.currency || order.fashionHouse.currency;
      const total = order.invoice?.total ?? order.price + Math.round(order.price * 0.075);
      paid = payments.length > 0 && payments.every(p => p.currency === currency && p.state === "collected") && payments.reduce((sum, p) => sum + moneyUnits(p.amount), 0n) === moneyUnits(`${total}.00`);
    }
    if (!paid) throw new ConflictError("Full payment must be verified before confirming collection.");
    const collectedAt = new Date();
    const changed = await this.database.client.order.updateMany({ where: { id: order.id, customer: { userId: input.authUserId }, status: order.status, customerCollectedAt: null, cancellationRequestedAt: null }, data: { status: "completed", customerCollectedAt: collectedAt } });
    if (!changed.count) {
      const latest = await this.database.client.order.findFirst({ where: { id: order.id, customer: { userId: input.authUserId } } });
      if (!latest?.customerCollectedAt) throw new ConflictError("The order changed. Refresh before trying again.");
      return { status: "completed", customerCollectedAt: latest.customerCollectedAt };
    }
    void sendNotificationToAdmin(order.fashionHouseId, "Collection confirmed", `${order.customer.name || "The customer"} confirmed collection.`, { screen: "orders", orderId: order.id, senderId: input.authUserId });
    // Customer confirmation is recorded, but seller transfers remain disabled.
    return { status: "completed", customerCollectedAt: collectedAt };
  }

  async post(input: OrdersInput<"post">) {

    const fhId = getOwnFashionHouseId(input);
    const idempotencyKey = readIdempotencyKey(input.headers);
    const { customerId, itemName, price, staffId } = input.body;

    if (!customerId || !itemName || !price) {
      return rejectRequest({ error: "Please select a customer and enter the item name and price." }, 400);
    }

    // Tenant Isolation: Verify customer belongs to the tenant
    const customer = await this.database.client.customer.findFirst({
      where: { id: customerId, fashionHouseId: fhId },
    });
    if (!customer) {
      return rejectRequest({ error: "Customer not found in your fashion house." }, 404);
    }

    const assignedStaffId = staffId || (input.authRole === "staff" ? input.authUserId : null);

    if (assignedStaffId) {
      const staff = await this.database.client.user.findFirst({
        where: { id: assignedStaffId, fashionHouseId: fhId, role: "staff", active: true },
        select: { id: true },
      });
      if (!staff) return rejectRequest({ error: "Staff member not found." }, 404);
    }

    if (idempotencyKey) {
      const priorOrder = await this.database.client.order.findFirst({
        where: { fashionHouseId: fhId, idempotencyKey },
      });
      if (priorOrder) return result(priorOrder, 200);
    }

    let order;
    try {
      order = await this.database.client.order.create({
        data: {
          fashionHouseId: fhId,
          customerId,
          itemName,
          price,
          staffId: assignedStaffId,
          status: "order_placed",
          idempotencyKey,
        },
      });
    } catch (error) {
      if (!idempotencyKey || !isUniqueConstraintError(error)) throw error;
      const existing = await this.database.client.order.findFirst({ where: { fashionHouseId: fhId, idempotencyKey } });
      if (!existing) throw error;
      return result(existing, 200);
    }

    return result(order, 201);

  }

  async get(input: OrdersInput<"get">) {

    const fhId = getOwnFashionHouseId(input);
    const { page, limit } = input.query as unknown as CollectionPagination;
    const whereClause: any = { fashionHouseId: fhId };

    if (input.authRole === "staff") {
      whereClause.staffId = input.authUserId;
    }

    const orders = await this.database.client.order.findMany({
      where: whereClause,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...collectionWindow(page, limit),
      include: {
        fashionHouse: { select: { currency: true } },
        customer: { select: { id: true, name: true, phone: true } },
        staff: { select: { id: true, name: true, email: true } },
        invoice: {
          select: {
            id: true,
            total: true,
            currency: true,
            paymentStatus: true,
            createdAt: true,
          },
        },
      },
    });

    // Backfill the workflow transition for purchases collected before automatic
    // preparation was introduced. Invoice labels/client flags are not evidence.
    if (input.authRole === "admin" && process.env.BACHS_PAYMENTS_MODE === "sandbox") {
      for (const order of orders) {
        if (!isReadyOrder(order.items) || !["pending_admin_review", "order_placed", "pending", "booked"].includes(order.status)) continue;
        const total = order.invoice?.total ?? order.price + Math.round(order.price * 0.075);
        const currency = order.invoice?.currency ?? order.fashionHouse.currency;
        if (!Number.isSafeInteger(total) || total <= 0) continue;
        const changed = await this.database.identityClient.$executeRaw`
          UPDATE orders o SET status='in_production', "updatedAt"=now()
          WHERE o.id=${order.id} AND o."fashionHouseId"=${fhId} AND o.status=${order.status}
            AND EXISTS (SELECT 1 FROM payment_attempts p WHERE p."orderId"=o.id
              AND p.phase='full' AND p.state='collected' AND p.currency=${currency} AND p.amount=${String(total)}::numeric)
            AND NOT EXISTS (SELECT 1 FROM payment_attempts p WHERE p."orderId"=o.id
              AND (p.state IN ('review','submitting') OR (p.state='collected' AND (p.phase<>'full' OR p.currency<>${currency}))))`;
        if (changed === 1) order.status = "in_production";
      }
    }
    const declineRecords = orders.length ? await this.database.client.$queryRaw<Array<{ targetId: string; comment: string }>>`SELECT DISTINCT ON ("targetId") "targetId", comment FROM decline_records WHERE "fashionHouseId" = ${fhId} AND "targetId" = ANY(${orders.map(order => order.id)}::text[]) ORDER BY "targetId", "createdAt" DESC` : [];
    return collectionPage(orders.map(order => ({ ...order, declineComment: declineRecords.find(record => record.targetId === order.id)?.comment || null })), page, limit);

  }

  async getById(input: OrdersInput<"getById">) {

    const fhId = getOwnFashionHouseId(input);
    const order = await this.database.client.order.findFirst({
      where: { id: routeParam(input, "id"), fashionHouseId: fhId },
      include: {
        customer: {
          include: {
            measurements: { orderBy: { recordedAt: "desc" } },
          },
        },
        staff: { select: { id: true, name: true, email: true } },
        booking: { select: { catalogSnapshot: true, styleNotes: true, preferredDate: true, preferredTime: true, catalogItem: { select: { name: true, imageUrl: true } } } },
      },
    });

    if (input.authRole === "staff" && (!order || order.staffId !== input.authUserId)) return rejectRequest({ error: "This order is not assigned to you." }, 403);
    if (!order) {
      const booking = await this.database.client.booking.findFirst({
        where: { id: routeParam(input, "id"), fashionHouseId: fhId },
        include: { customer: { select: { id: true, name: true, email: true } }, availableSlot: true },
      });
      if (!booking) return rejectRequest({ error: "Order or appointment not found." }, 404);
      const customer = await this.database.client.customer.findFirst({ where: { fashionHouseId: fhId, userId: booking.customerId }, include: { measurements: { orderBy: { recordedAt: "desc" } } } });
      return { id: booking.id, bookingId: booking.id, isBooking: true, purpose: booking.purpose, itemName: booking.styleNotes, status: booking.status, createdAt: booking.createdAt, price: null,
        availableSlot: booking.availableSlot, preferredDate: booking.preferredDate, preferredTime: booking.preferredTime,
        customer: { ...booking.customer, phone: customer?.phone ?? null, measurements: customer?.measurements ?? [] }, staff: null };
    }

    let measurements = order.customer.measurements || [];
    // Keep the exact saved fit used when ordering, even after later edits.
    if (Array.isArray(order.items)) {
      const saved = order.items.find(line => line && typeof line === "object" && !Array.isArray(line) && line.measurementSource === "saved");
      if (saved && typeof saved === "object" && !Array.isArray(saved) && Array.isArray(saved.measurements)) {
        measurements = saved.measurements.flatMap((row, index) => {
          if (!row || typeof row !== "object" || Array.isArray(row) || typeof row.field !== "string" || typeof row.value !== "number" || typeof row.unit !== "string" || typeof row.recordedAt !== "string") return [];
          return [{ id: `snapshot-${index}`, customerId: order.customerId, field: row.field, value: row.value, unit: row.unit, recordedAt: new Date(row.recordedAt) }];
        });
      }
    }

    return {
      ...order,
      reference: buildOrderReference(order.items, order.booking),
      customer: {
        ...order.customer,
        measurements,
      },
    };

  }

  async patchByIdAssign(input: OrdersInput<"patchByIdAssign">) {

    const fhId = getOwnFashionHouseId(input);
    const { staffId } = input.body;

    const order = await this.database.client.order.findFirst({
      where: { id: routeParam(input, "id"), fashionHouseId: fhId },
    });
    if (!order) {
      return rejectRequest({ error: "Order not found." }, 404);
    }

    if (staffId) {
      const staffUser = await this.database.client.user.findFirst({
        where: { id: staffId, fashionHouseId: fhId, role: "staff", active: true },
      });
      if (!staffUser) {
        return rejectRequest({ error: "Choose an activated staff member from your fashion house." }, 400);
      }
    }

    const updated = await this.database.client.order.update({
      where: { id: routeParam(input, "id"), fashionHouseId: fhId },
      data: { staffId: staffId || null },
      include: {
        staff: { select: { id: true, name: true, email: true } },
      },
    });

    return updated;

  }

  // Called only after the tracking endpoint has verified ownership of the
  // booking/order. Never expose the private history endpoint to customers.
  private async customerDeclineReason(houseId: string, targetIds: string[]) {
    const records = await this.database.identityClient.$queryRaw<Array<{ comment: string }>>`SELECT comment FROM decline_records WHERE "fashionHouseId" = ${houseId} AND "targetId" = ANY(${targetIds}::text[]) ORDER BY "createdAt" DESC LIMIT 1`;
    return records[0]?.comment || null;
  }

  async patchByIdStatus(input: OrdersInput<"patchByIdStatus">) {

    const fhId = getOwnFashionHouseId(input);
    const { status } = input.body;
    if (status === "declined" && input.authRole !== "admin") return rejectRequest({ error: "Only the fashion house admin can decline an order." }, 403);

    // Tenant Isolation: Verify order belongs to this tenant — also pull customer & fashion house for notification
    const order = await this.database.client.order.findFirst({
      where: { id: routeParam(input, "id"), fashionHouseId: fhId },
      include: {
        customer: { select: { userId: true, name: true } },
        fashionHouse: { select: { shopName: true } },
      },
    });
    if (!order) {
      return rejectRequest({ error: "Order not found." }, 404);
    }

    const readyToWear = isReadyOrder(order.items);
    if (readyToWear && status === "declined") return rejectRequest({ error: "Ready-to-wear purchases are not order requests. Use the cancellation/refund process instead." }, 409);
    if (readyToWear && ["pending_admin_review", "order_placed", "pending", "booked"].includes(order.status) && status !== "cancelled") return rejectRequest({ error: "Payment must be verified before preparing this purchase. No acceptance step is required." }, 409);
    if (input.authRole === "admin" && !readyToWear && !["declined", "cancelled"].includes(status)) {
      return rejectRequest({ error: "The assigned staff member updates custom-fit production progress." }, 403);
    }
    if (input.authRole === "staff" && (readyToWear || order.staffId !== input.authUserId)) {
      return rejectRequest({ error: "You can update only custom-fit orders assigned to you." }, 403);
    }

    if (order.status === status) return order;
    const { updated, changed } = await this.database.client.$transaction(async tx => {
      const claim = await tx.order.updateMany({
        where: { id: order.id, fashionHouseId: fhId, status: order.status, staffId: order.staffId },
        data: { status },
      });
      const updated = await tx.order.findFirst({ where: { id: order.id, fashionHouseId: fhId } });
      if (!updated) return rejectRequest({ error: "This order is no longer available. Refresh your orders and try again." }, 409);
      if (!claim.count && updated.status !== status) return rejectRequest({ error: "This order was updated by someone else. Refresh your orders before trying again." }, 409);
      if (claim.count && status === "declined") await saveDecline(tx, fhId, order.id, input.authUserId!, input.body.comment || "Declined by fashion house");
      if (claim.count && order.bookingId) await tx.booking.updateMany({ where: { id: order.bookingId, fashionHouseId: fhId }, data: { status } });
      return { updated, changed: claim.count > 0 };
    });
    if (!changed) return updated;

    // Fire push notification to the customer (non-blocking)
    const notif = readyToWear && status === "in_production"
      ? { title: "Order accepted", body: "Your ready-to-wear order is being prepared for pickup." }
      : STATUS_LABELS[status];
    const customerUserId = order.customer?.userId;
    const alreadyCompleted = ["completed", "delivered"].includes(order.status);
    const completing = ["completed", "delivered"].includes(status);
    if (notif && customerUserId && !(alreadyCompleted && completing)) {
      const shopName = order.fashionHouse?.shopName || "The Fashion House";
      sendNotificationToUser(
        customerUserId,
        notif.title,
        status === "declined" ? `${shopName} declined your order. ${input.body.comment || "Open the order to see the details."}` : completing ? `Your order from ${shopName} is complete. Thank you for choosing Owuja!` : `${shopName}: ${notif.body}`,
        { screen: "order-details", orderId: order.id, status }
      );
    }

    return updated;

  }

}

