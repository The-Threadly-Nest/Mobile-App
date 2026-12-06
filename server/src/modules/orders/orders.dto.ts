import { catalogCheckoutSchema, updateOrderStatusSchema, measurementBookingSchema, existingMeasurementsOrderSchema } from "../../schemas/orders.schema";
import { collectionPaginationSchema } from "../../schemas/pagination.schema";
import type { ValidatedInput } from "../../core/http/endpoint-input";
import { manualOrderSchema, assignOrderSchema } from "../../schemas/endpoint-bodies.schema";
import { z } from 'zod';

export const ordersInputs = {
  getMyOrders: { query: collectionPaginationSchema },
  postCatalogCheckout: { body: catalogCheckoutSchema },
  postMeasurementBooking: { body: measurementBookingSchema },
  postExistingMeasurements: { body: existingMeasurementsOrderSchema },
  postMyOrders: {},
  getTrackById: {},
  postTrackByIdCancel: {},
  postRequestCancellation: {},
  postConfirmCollection: {},
  post: { body: manualOrderSchema },
  get: { query: collectionPaginationSchema },
  getById: {},
  discount: {body:z.object({amount:z.number().int().positive().max(2147483647),reason:z.string().trim().min(3).max(200)}).strict()},
  patchByIdAssign: { body: assignOrderSchema },
  patchByIdStatus: { body: updateOrderStatusSchema },
} as const;

export type OrdersInput<K extends keyof typeof ordersInputs> = ValidatedInput<(typeof ordersInputs)[K]>;
